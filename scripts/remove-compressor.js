const fs = require('fs');
const path = require('path');

// Load .env.local if env vars not explicitly passed
if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
  const envPath = path.resolve(__dirname, '../.env.local');
  if (fs.existsSync(envPath)) {
    for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
      const t = line.trim();
      if (!t || t.startsWith('#')) continue;
      const eq = t.indexOf('=');
      if (eq > -1) process.env[t.slice(0, eq).trim()] = t.slice(eq + 1).trim();
    }
  }
}

const { getSupabaseAdmin } = require('../api/_lib/supabase');

function stripCompressorMenu(items = []) {
  return items
    .filter((item) => !/compressor/i.test(item?.label || '') && !/compressor/i.test(item?.url || ''))
    .map((item) => ({
      ...item,
      children: Array.isArray(item.children) ? stripCompressorMenu(item.children) : [],
    }));
}

async function run() {
  const supabase = getSupabaseAdmin();

  // 1. Delete obsolete Compressor product(s)
  const { data: compProducts } = await supabase
    .from('products')
    .select('id, name, slug, images')
    .or('slug.eq.compressor-2,name.ilike.compressor,main_category.ilike.%compressor%');

  const candidateImages = new Set();
  for (const p of compProducts || []) {
    for (const img of p.images || []) candidateImages.add(img);
    await supabase.from('products').delete().eq('id', p.id);
    console.log(`Deleted product: ${p.name} (${p.slug})`);
  }

  // 2. Remove Compressor from site_settings.categories
  const { data: catRow } = await supabase
    .from('site_settings')
    .select('value')
    .eq('key', 'categories')
    .maybeSingle();

  if (Array.isArray(catRow?.value)) {
    const cleanedCats = catRow.value.filter(
      (c) => !/compressor|comprssor/i.test(c.title || c.slug || '')
    );
    await supabase.from('site_settings').upsert({
      key: 'categories',
      value: cleanedCats,
      updated_at: new Date().toISOString(),
    });
    console.log(`Categories remaining: ${cleanedCats.length}`);
  }

  // 3. Remove Compressor from site_settings.menu
  const { data: menuRow } = await supabase
    .from('site_settings')
    .select('value')
    .eq('key', 'menu')
    .maybeSingle();

  if (Array.isArray(menuRow?.value)) {
    const cleanedMenu = stripCompressorMenu(menuRow.value);
    await supabase.from('site_settings').upsert({
      key: 'menu',
      value: cleanedMenu,
      updated_at: new Date().toISOString(),
    });
    console.log('Cleaned Compressor from navigation menu.');
  }

  // 4. Remove Compressor page if any
  await supabase.from('pages').delete().eq('slug', 'compressor');

  // 5. Remove Compressor-only media if not used by any remaining product/page
  if (candidateImages.size) {
    const { data: remainingProducts } = await supabase.from('products').select('images');
    const usedElsewhere = new Set();
    for (const p of remainingProducts || []) {
      for (const img of p.images || []) usedElsewhere.add(img);
    }
    for (const imgUrl of candidateImages) {
      if (!usedElsewhere.has(imgUrl)) {
        await supabase.from('media').delete().eq('url', imgUrl);
        console.log(`Removed unused Compressor media record: ${imgUrl}`);
      }
    }
  }

  console.log('Compressor removal complete!');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
