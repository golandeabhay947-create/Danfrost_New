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

const SKIP_FILES = new Set(['header.html', 'footer.html', 'test-form.html']);

function extractTitle(html, fallback) {
  const m = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  return m ? m[1].trim() : fallback;
}

function extractMetaDesc(html) {
  const m = html.match(/<meta\s+name=["']description["']\s+content=["']([^"']*)["']/i);
  return m ? m[1].trim() : '';
}

function extractMainBody(html) {
  let content = html;
  const headerEnd = content.search(/<\/header>/i);
  if (headerEnd !== -1) {
    content = content.slice(headerEnd + '</header>'.length);
  } else {
    const bodyStart = content.search(/<body[^>]*>/i);
    if (bodyStart !== -1) content = content.slice(content.indexOf('>', bodyStart) + 1);
  }

  const footerStart = content.search(/<footer[\s>]/i);
  if (footerStart !== -1) {
    content = content.slice(0, footerStart);
  } else {
    const bodyEnd = content.search(/<\/body>/i);
    if (bodyEnd !== -1) content = content.slice(0, bodyEnd);
  }
  return content.trim();
}

async function run() {
  const supabase = getSupabaseAdmin();
  const rootDir = path.resolve(__dirname, '..');
  const files = fs.readdirSync(rootDir).filter((f) => f.endsWith('.html') && !SKIP_FILES.has(f));

  console.log(`Found ${files.length} HTML pages to seed...`);

  for (const file of files) {
    const slug = file.replace(/\.html$/, '');
    const html = fs.readFileSync(path.join(rootDir, file), 'utf8');
    const title = extractTitle(html, slug);
    const metaDesc = extractMetaDesc(html);
    const bodyHtml = extractMainBody(html);

    const { error } = await supabase.from('pages').upsert(
      {
        slug,
        title,
        status: 'published',
        seo_title: title,
        meta_description: metaDesc,
        canonical_url: `https://danfrost.in/${slug === 'index' ? '' : slug}`,
        robots: 'index, follow',
        body_html: bodyHtml,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'slug' }
    );

    if (error) {
      console.error(`Failed ${slug}:`, error.message);
    } else {
      console.log(`Seeded page: ${slug} (${title})`);
    }
  }

  // Seed default header/footer/menu if not present
  const defaults = {
    header: {
      logo: '/images/danfrost_header_logo.png',
      phone: '9811308829',
      whatsapp: '919811308829',
      enquiryLabel: 'Get Enquiry',
      enquiryUrl: '/contact',
    },
    footer: {
      logo: '/images/Danfrost-footer-logo.png',
      description:
        "Danfrost Private Limited is India's trusted manufacturer of RO plants, commercial kitchen equipment, and hygiene solutions. Engineering purity and performance since 2005.",
      copyright: '© 2025 Danfrost Private Limited. All Rights Reserved.',
      address: 'B-114, Mohammadpur, New Delhi 110066, India',
      phone: '9811308829',
      email: 'rohtash@danfrost.in',
      socials: [
        { label: 'Facebook', url: 'https://www.facebook.com/danfrostindia' },
        { label: 'Instagram', url: 'https://www.instagram.com/DanfrostIndia/' },
        { label: 'X (Twitter)', url: 'https://x.com/DanfrostIndia' },
        { label: 'LinkedIn', url: 'https://www.linkedin.com/in/rohtash-singh-841746192/' },
        { label: 'YouTube', url: 'https://www.youtube.com/@DanfrostIndia' },
      ],
    },
    menu: [
      { label: 'Home', url: 'index.html', visible: true, children: [] },
      { label: 'About', url: 'about.html', visible: true, children: [] },
      { label: 'Services', url: 'services.html', visible: true, children: [] },
      { label: 'Contact', url: 'contact.html', visible: true, children: [] },
    ],
    website: {
      siteName: 'Danfrost Private Limited',
      notifyEmail: 'rohtash@danfrost.in',
      gaId: '',
    },
  };

  for (const [key, value] of Object.entries(defaults)) {
    const { data: existing } = await supabase.from('site_settings').select('key').eq('key', key).maybeSingle();
    if (!existing) {
      await supabase.from('site_settings').insert({ key, value });
      console.log(`Seeded setting: ${key}`);
    }
  }

  console.log('Done seeding!');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
