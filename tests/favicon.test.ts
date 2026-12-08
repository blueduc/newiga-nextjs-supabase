import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';

const resolve = (relative: string) => fileURLToPath(new URL(relative, import.meta.url));

const BRAND_LOGO = readFileSync(resolve('../src/components/BrandLogo.tsx'), 'utf8');
const FAVICON = readFileSync(resolve('../public/favicon.svg'), 'utf8');

/** Tailwind emerald shades used by the homepage brand mark. */
const EMERALD = {
  50: '#ecfdf5',
  100: '#d1fae5',
  600: '#059669',
};

function kebab(name: string) {
  return name.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
}

/** Icon names imported from lucide-react by BrandLogo, e.g. ['Box', 'Sparkles']. */
function brandLogoIconNames() {
  const match = BRAND_LOGO.match(/import\s*\{([^}]+)\}\s*from\s*'lucide-react'/);
  assert.ok(match, 'BrandLogo should import its icons from lucide-react');
  return match[1]
    .split(',')
    .map((name) => name.trim())
    .filter(Boolean);
}

/** The raw `d` attributes lucide uses to draw the given icon. */
function lucidePaths(iconName: string) {
  const source = readFileSync(
    resolve(`../node_modules/lucide-react/dist/esm/icons/${kebab(iconName)}.js`),
    'utf8',
  );
  const paths = [...source.matchAll(/d:\s*"([^"]+)"/g)].map((m) => m[1]);
  assert.ok(paths.length > 0, `expected lucide icon ${iconName} to expose path data`);
  return paths;
}

describe('favicon', () => {
  it('is a self-contained svg sized for a browser tab', () => {
    assert.match(FAVICON, /<svg[^>]*viewBox="0 0 32 32"/);
    assert.match(FAVICON, /xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
    assert.doesNotMatch(FAVICON, /<image|xlink:href|https?:\/\/(?!www\.w3\.org)/);
  });

  it('draws the same lucide icons as the homepage brand mark', () => {
    const icons = brandLogoIconNames();
    assert.deepEqual(icons, ['Box', 'Sparkles']);

    for (const icon of icons) {
      for (const d of lucidePaths(icon)) {
        assert.ok(
          FAVICON.includes(d),
          `favicon is missing the ${icon} path data used by BrandLogo: ${d}`,
        );
      }
    }
  });

  it('uses the emerald palette of the homepage brand mark', () => {
    assert.match(BRAND_LOGO, /bg-emerald-50/);
    assert.match(BRAND_LOGO, /ring-emerald-100/);
    assert.match(BRAND_LOGO, /text-emerald-600/);

    for (const [shade, hex] of Object.entries(EMERALD)) {
      assert.ok(
        FAVICON.toLowerCase().includes(hex),
        `favicon should use emerald-${shade} (${hex}) like BrandLogo does`,
      );
    }
  });

  it('keeps the rounded-square badge of the homepage brand mark', () => {
    assert.match(BRAND_LOGO, /rounded-2xl/);
    assert.match(FAVICON, /<rect[^>]*rx="/);
  });
});
