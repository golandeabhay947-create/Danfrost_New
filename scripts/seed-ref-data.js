const fs = require('fs');
const path = require('path');

// Load .env.local
const envPath = path.resolve(__dirname, '../.env.local');
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith('#')) continue;
    const eq = t.indexOf('=');
    if (eq > -1) process.env[t.slice(0, eq).trim()] = t.slice(eq + 1).trim();
  }
}

const { getSupabaseAdmin } = require('../api/_lib/supabase');

const REF_DATA_DIR = 'C:\\Users\\Abhay\\.gemini\\antigravity\\brain\\7596ba01-ed25-49e1-8a2a-0aa309fdf5b8\\scratch\\ref-repo\\backend\\data';

function normImg(url) {
  return String(url || '')
    .replace(/^\/frontend\/images\//, '/images/')
    .replace(/^\/frontend\/uploads\//, '/images/');
}

async function run() {
  const supabase = getSupabaseAdmin();

  const categories = JSON.parse(fs.readFileSync(path.join(REF_DATA_DIR, 'categories.json'), 'utf8'));
  const products = JSON.parse(fs.readFileSync(path.join(REF_DATA_DIR, 'products.json'), 'utf8'));
  const navigation = JSON.parse(fs.readFileSync(path.join(REF_DATA_DIR, 'navigation.json'), 'utf8'));

  // 1. Build structured categories map & save to site_settings
  const catById = Object.fromEntries(categories.map((c) => [c.id, c]));
  const mainCats = categories
    .filter((c) => !c.parentId && c.navigationHidden !== '1' && !/compressor|comprssor/i.test(c.title || c.slug || ''))
    .map((main) => ({
      id: main.id,
      title: main.title,
      slug: main.slug,
      subcategories: categories
        .filter((sub) => sub.parentId === main.id && sub.navigationHidden !== '1')
        .map((sub) => ({ id: sub.id, title: sub.title, slug: sub.slug })),
    }));

  await supabase.from('site_settings').upsert({
    key: 'categories',
    value: mainCats,
    updated_at: new Date().toISOString(),
  });
  console.log(`Seeded ${mainCats.length} main categories.`);

  // 2. Seed all products
  let count = 0;
  for (const p of products) {
    const cat = catById[p.category];
    let mainCategory = '';
    let subcategory = '';
    if (cat) {
      if (cat.parentId && catById[cat.parentId]) {
        mainCategory = catById[cat.parentId].title;
        subcategory = cat.title;
      } else {
        mainCategory = cat.title;
      }
    }

    if (/compressor|comprssor/i.test(mainCategory) || /compressor/i.test(p.title || '')) {
      continue;
    }

    const rawImgs = String(p.images || p.image || '')
      .split('\n')
      .map((s) => normImg(s.trim()))
      .filter(Boolean);

    const keyFeatures = String(p.keyFeatures || '')
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);

    const { error } = await supabase.from('products').upsert(
      {
        name: p.title,
        slug: p.slug,
        main_category: mainCategory,
        subcategory,
        status: p.status === 'published' ? 'published' : 'draft',
        short_description: p.shortDescription || '',
        detailed_description: p.description || '',
        key_features: keyFeatures,
        images: rawImgs,
        price: p.price || '',
        updated_at: p.updatedAt || new Date().toISOString(),
      },
      { onConflict: 'slug' }
    );

    if (error) {
      console.error(`Product error (${p.slug}):`, error.message);
    } else {
      count++;
    }
  }
  console.log(`Seeded ${count} products.`);

  // 3. Seed Header & Full Menu from navigation.json
  const headerNav = navigation.find((n) => n.id === 'site-header');
  if (headerNav) {
    const menuItems = typeof headerNav.menuItems === 'string'
      ? JSON.parse(headerNav.menuItems)
      : headerNav.menuItems;

    await supabase.from('site_settings').upsert({
      key: 'header',
      value: {
        logo: normImg(headerNav.logoUrl || '/images/danfrost_header_logo.png'),
        phone: headerNav.phoneNumber || '',
        whatsapp: headerNav.whatsappNumber || '',
        enquiryLabel: headerNav.enquiryLabel || 'Get Enquiry',
        enquiryUrl: headerNav.enquiryUrl || '/contact',
      },
      updated_at: new Date().toISOString(),
    });

    await supabase.from('site_settings').upsert({
      key: 'menu',
      value: menuItems,
      updated_at: new Date().toISOString(),
    });
    console.log('Seeded full header & nested menu.');
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
