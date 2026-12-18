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

async function getDeletedUrls(supabase) {
  const { data } = await supabase
    .from('site_settings')
    .select('value')
    .eq('key', 'deleted_media_urls')
    .maybeSingle();
  return Array.isArray(data?.value) ? data.value : [];
}

async function saveDeletedUrls(supabase, urls, adminId) {
  await supabase.from('site_settings').upsert({
    key: 'deleted_media_urls',
    value: [...new Set(urls)],
    updated_by: adminId,
    updated_at: new Date().toISOString(),
  });
}

async function findImageReferences(supabase, targetUrl) {
  const refs = [];
  if (!targetUrl) return refs;
  const normalized = String(targetUrl).replace(/^\.\//, '/');
  const bare = normalized.startsWith('/') ? normalized.slice(1) : normalized;

  const [{ data: products }, { data: pages }, { data: settings }] = await Promise.all([
    supabase.from('products').select('id, name, images'),
    supabase.from('pages').select('id, slug, title, og_image, body_html'),
    supabase.from('site_settings').select('key, value').in('key', ['header', 'footer']),
  ]);

  for (const p of products || []) {
    const imgs = Array.isArray(p.images) ? p.images : [];
    if (imgs.some((u) => u === targetUrl || u === normalized || u === bare)) {
      refs.push({ type: 'Product', name: p.name, id: p.id });
    }
  }

  for (const pg of pages || []) {
    const ogMatch = pg.og_image === targetUrl || pg.og_image === normalized;
    const bodyMatch =
      typeof pg.body_html === 'string' &&
      (pg.body_html.includes(targetUrl) || (bare && pg.body_html.includes(bare)));
    if (ogMatch || bodyMatch) {
      refs.push({ type: 'Page', name: `${pg.title} (/${pg.slug})`, id: pg.id });
    }
  }

  for (const s of settings || []) {
    const logo = s.value?.logo;
    if (logo && (logo === targetUrl || logo === normalized || logo === bare)) {
      refs.push({ type: 'Setting', name: `${s.key} logo`, id: s.key });
    }
  }

  return refs;
}

module.exports = async function handler(req, res) {
  const admin = await requireAdmin(req, res);
  if (!admin) return;

  const supabase = getSupabaseAdmin();

  try {
    if (req.method === 'GET') {
      const [{ data: dbMedia, error }, deletedUrls, { data: products }, { data: pages }, { data: settings }] = await Promise.all([
        supabase.from('media').select('*').order('created_at', { ascending: false }),
        getDeletedUrls(supabase),
        supabase.from('products').select('id, name, images'),
        supabase.from('pages').select('id, slug, title, og_image, body_html'),
        supabase.from('site_settings').select('key, value').in('key', ['header', 'footer']),
      ]);

      if (error) return res.status(500).json({ error: error.message });

      const deletedSet = new Set(deletedUrls);
      const rootDir = path.resolve(__dirname, '../../..');
      const localImages = scanLocalImages(path.join(rootDir, 'images'), rootDir);
      const dbUrls = new Set((dbMedia || []).map((m) => m.url));
      const merged = [
        ...(dbMedia || []).filter((m) => !deletedSet.has(m.url)),
        ...localImages.filter((l) => !dbUrls.has(l.url) && !deletedSet.has(l.url)),
      ];

      // Attach lightweight usage list for each media item
      const withUsage = merged.map((m) => {
        const used_by = [];
        const bare = m.url.startsWith('/') ? m.url.slice(1) : m.url;
        for (const p of products || []) {
          if (Array.isArray(p.images) && p.images.some((u) => u === m.url || u === bare)) {
            used_by.push(`Product: ${p.name}`);
          }
        }
        for (const pg of pages || []) {
          if (pg.og_image === m.url || (typeof pg.body_html === 'string' && pg.body_html.includes(bare))) {
            used_by.push(`Page: /${pg.slug}`);
          }
        }
        for (const s of settings || []) {
          if (s.value?.logo === m.url || s.value?.logo === bare) {
            used_by.push(`Setting: ${s.key} logo`);
          }
        }
        return { ...m, used_by };
      });

      return res.status(200).json({ media: withUsage });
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
          const uploadDir = path.resolve(__dirname, '../../../images/uploads');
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
      return res.status(201).json({ item: { ...data, used_by: [] } });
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
      const force = req.query?.force === '1';
      if (!id) {
        return res.status(400).json({ error: 'Media id is required.' });
      }

      const idStr = String(id);
      let targetUrl = '';
      let targetFilename = idStr;

      if (idStr.startsWith('local:')) {
        targetUrl = '/' + idStr.slice('local:'.length);
        targetFilename = path.basename(targetUrl);
      } else {
        const { data: existing, error: fetchErr } = await supabase
          .from('media')
          .select('id, url, filename')
          .eq('id', id)
          .maybeSingle();

        if (fetchErr) return res.status(500).json({ error: fetchErr.message });
        if (!existing) return res.status(404).json({ error: 'Media item not found.' });
        targetUrl = existing.url;
        targetFilename = existing.filename;
      }

      // Check references before deleting
      const references = await findImageReferences(supabase, targetUrl);
      if (references.length > 0 && !force) {
        return res.status(409).json({
          error: `Cannot delete "${targetFilename}" because it is currently used by ${references.length} item(s). Replace or remove those references first.`,
          inUse: true,
          references,
        });
      }

      // Delete DB record if it has a UUID
      if (!idStr.startsWith('local:')) {
        const { error: delErr } = await supabase.from('media').delete().eq('id', id);
        if (delErr) return res.status(500).json({ error: delErr.message });
      }

      // Delete physical file if uploaded locally or to Supabase Storage
      if (targetUrl.startsWith('/images/uploads/')) {
        const rootDir = path.resolve(__dirname, '../../..');
        const localPath = path.join(rootDir, targetUrl.slice(1));
        if (localPath.startsWith(path.join(rootDir, 'images/uploads')) && fs.existsSync(localPath)) {
          fs.unlinkSync(localPath);
        }
      } else if (targetUrl.includes('/storage/v1/object/public/media/')) {
        const storageName = targetUrl.split('/storage/v1/object/public/media/')[1];
        if (storageName) {
          await supabase.storage.from('media').remove([decodeURIComponent(storageName)]).catch(() => {});
        }
      }

      // If it was a static /images/ file, record it in deleted_media_urls so scanLocalImages never re-adds it
      if (targetUrl.startsWith('/images/') && !targetUrl.startsWith('/images/uploads/')) {
        const deletedUrls = await getDeletedUrls(supabase);
        deletedUrls.push(targetUrl);
        await saveDeletedUrls(supabase, deletedUrls, admin.sub);
      }

      await logActivity(supabase, admin, 'deleted media', targetFilename);
      return res.status(200).json({ ok: true });
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Server error' });
  }
};
