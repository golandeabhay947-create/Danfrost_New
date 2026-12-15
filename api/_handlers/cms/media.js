const fs = require('fs');
const path = require('path');
const { getSupabaseAdmin } = require('../../_lib/supabase');
const { requireAdmin, logActivity, readJsonBody } = require('../../_lib/auth');

const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg']);

function scanLocalImages(dir, baseDir, results = []) {
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      scanLocalImages(full, baseDir, results);
    } else {
      const ext = path.extname(entry.name).toLowerCase();
      if (IMAGE_EXTS.has(ext)) {
        const rel = path.relative(baseDir, full).replace(/\\/g, '/');
        const stat = fs.statSync(full);
        results.push({
          id: `local:${rel}`,
          filename: entry.name,
          url: `/${rel}`,
          folder: rel.includes('uploads/') ? 'Uploads' : 'Website images',
          alt_text: '',
          size_bytes: stat.size,
          dimensions: '',
          is_local: true,
        });
      }
    }
  }
  return results;
}

module.exports = async function handler(req, res) {
  const admin = requireAdmin(req, res);
  if (!admin) return;

  const supabase = getSupabaseAdmin();

  try {
    if (req.method === 'GET') {
      const { data: dbMedia, error } = await supabase
        .from('media')
        .select('*')
        .order('created_at', { ascending: false });

      if (error) return res.status(500).json({ error: error.message });

      const rootDir = path.resolve(__dirname, '../../..');
      const localImages = scanLocalImages(path.join(rootDir, 'images'), rootDir);
      const dbUrls = new Set((dbMedia || []).map((m) => m.url));
      const merged = [
        ...(dbMedia || []),
        ...localImages.filter((l) => !dbUrls.has(l.url)),
      ];

      return res.status(200).json({ media: merged });
    }

    if (!['super_admin', 'admin', 'editor'].includes(admin.role)) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    if (req.method === 'POST') {
      const body = await readJsonBody(req);
      const { filename, dataUrl, folder, alt_text } = body || {};
      if (!filename || !dataUrl) {
        return res.status(400).json({ error: 'Filename and file data are required.' });
      }

      const match = String(dataUrl).match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
      if (!match) {
        return res.status(400).json({ error: 'Invalid image data.' });
      }

      const buffer = Buffer.from(match[2], 'base64');
      if (buffer.length > 5 * 1024 * 1024) {
        return res.status(400).json({ error: 'Image must be under 5 MB.' });
      }

      const safeName = `${Date.now()}-${String(filename).replace(/[^a-zA-Z0-9._-]/g, '_')}`;
      let publicUrl = dataUrl;

      // Try Supabase Storage bucket 'media' first, fall back to local /images/uploads/
      const { error: uploadErr } = await supabase.storage
        .from('media')
        .upload(safeName, buffer, { contentType: match[1], upsert: true });

      if (!uploadErr) {
        const { data: pub } = supabase.storage.from('media').getPublicUrl(safeName);
        if (pub?.publicUrl) publicUrl = pub.publicUrl;
      } else {
        try {
          const uploadDir = path.resolve(__dirname, '../../images/uploads');
          fs.mkdirSync(uploadDir, { recursive: true });
          fs.writeFileSync(path.join(uploadDir, safeName), buffer);
          publicUrl = `/images/uploads/${safeName}`;
        } catch {
          // On read-only serverless without bucket, keep dataUrl
        }
      }

      const { data, error } = await supabase
        .from('media')
        .insert({
          filename: String(filename),
          url: publicUrl,
          folder: String(folder || 'Uploads').trim() || 'Uploads',
          alt_text: String(alt_text || ''),
          size_bytes: buffer.length,
          uploaded_by: admin.sub,
        })
        .select('*')
        .single();

      if (error) return res.status(500).json({ error: error.message });
      await logActivity(supabase, admin, 'uploaded media', filename);
      return res.status(201).json({ item: data });
    }

    if (req.method === 'PUT') {
      const body = await readJsonBody(req);
      if (!body.id || String(body.id).startsWith('local:')) {
        return res.status(400).json({ error: 'Only saved media records can be updated.' });
      }
      const { data, error } = await supabase
        .from('media')
        .update({
          alt_text: body.alt_text ?? '',
          folder: body.folder ?? 'Website images',
        })
        .eq('id', body.id)
        .select('*')
        .single();

      if (error) return res.status(500).json({ error: error.message });
      return res.status(200).json({ item: data });
    }

    if (req.method === 'DELETE') {
      const id = req.query?.id || (await readJsonBody(req))?.id;
      if (!id) {
        return res.status(400).json({ error: 'Media id is required.' });
      }

      const idStr = String(id);
      if (idStr.startsWith('local:')) {
        const rel = idStr.slice('local:'.length);
        if (!rel.startsWith('images/uploads/')) {
          return res.status(400).json({ error: 'Cannot delete built-in local asset.' });
        }
        const rootDir = path.resolve(__dirname, '../../..');
        const targetPath = path.join(rootDir, rel);
        if (targetPath.startsWith(path.join(rootDir, 'images/uploads')) && fs.existsSync(targetPath)) {
          fs.unlinkSync(targetPath);
        }
        await logActivity(supabase, admin, 'deleted media', rel);
        return res.status(200).json({ ok: true });
      }

      const { data: existing } = await supabase.from('media').select('url, filename').eq('id', id).maybeSingle();
      const { error } = await supabase.from('media').delete().eq('id', id);
      if (error) return res.status(500).json({ error: error.message });

      if (existing?.url) {
        if (existing.url.startsWith('/images/uploads/')) {
          const rootDir = path.resolve(__dirname, '../../..');
          const localPath = path.join(rootDir, existing.url.slice(1));
          if (localPath.startsWith(path.join(rootDir, 'images/uploads')) && fs.existsSync(localPath)) {
            fs.unlinkSync(localPath);
          }
        } else if (existing.url.includes('/storage/v1/object/public/media/')) {
          const storageName = existing.url.split('/storage/v1/object/public/media/')[1];
          if (storageName) {
            await supabase.storage.from('media').remove([decodeURIComponent(storageName)]).catch(() => {});
          }
        }
      }

      await logActivity(supabase, admin, 'deleted media', existing?.filename || id);
      return res.status(200).json({ ok: true });
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Server error' });
  }
};
