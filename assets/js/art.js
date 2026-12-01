(function () {
  function hash(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }
  function rng(seed) {
    let a = hash(String(seed));
    return function () {
      a |= 0;
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const palettes = {
    dusk: [['#f7c6ba', '#eaa4ad', '#8d7aa8', '#464a73'], ['#f9d7b0', '#e8a28b', '#98718e', '#3d405b'], ['#ffd6bd', '#eea9a1', '#73658b', '#2f3557']],
    sea: [['#d9f0ec', '#9acdd0', '#5798a7', '#31566b'], ['#e4f0e6', '#a8d4c8', '#6ba7a1', '#3c6670'], ['#d5e6f2', '#9ec2dc', '#6288ab', '#364b68']],
    forest: [['#e7e4c8', '#b7c5a1', '#6f8c70', '#354e4d'], ['#efe7d2', '#ccbea0', '#849778', '#3c4d42'], ['#dfe6d4', '#aabf9a', '#5f806b', '#314844']],
    night: [['#202944', '#333c63', '#5f5a89', '#161a2c'], ['#1c2938', '#2d4a56', '#54797b', '#111b26'], ['#272038', '#463953', '#7e657b', '#171521']],
    city: [['#f4d8c0', '#e0a58a', '#8b6b76', '#42445e'], ['#dbe3ee', '#b5c0d2', '#7e879e', '#34394f'], ['#f6ddc6', '#d3a596', '#7a768e', '#33364d']],
    field: [['#f8e9c8', '#ead196', '#b8a46f', '#6f7359'], ['#f6e5cf', '#dbbd93', '#a58968', '#626654'], ['#f4eccf', '#cdd39f', '#89946d', '#4e5a4d']]
  };
  const types = ['dusk', 'sea', 'forest', 'night', 'city', 'field'];

  function svgToData(svg) {
    // encodeURIComponent leaves apostrophes untouched, which breaks `url('…')`
    // when the data URI is used inside an inline CSS declaration.
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg).replace(/'/g, '%27');
  }

  function scene(seed, options = {}) {
    const r = rng(seed);
    const type = options.type || types[Math.floor(r() * types.length)];
    const sets = palettes[type] || palettes.dusk;
    const p = sets[Math.floor(r() * sets.length)];
    const w = options.w || 900;
    const h = options.h || 700;
    const id = 'g' + hash(seed);
    const scale = w / 900;
    let hills = '';
    for (let layer = 0; layer < 3; layer++) {
      const baseY = h * (0.48 + layer * 0.14) + r() * h * 0.06;
      let d = `M0 ${h} L0 ${baseY}`;
      const steps = 5 + Math.floor(r() * 4);
      for (let i = 1; i <= steps; i++) {
        const x = (w / steps) * i;
        const y = baseY + (r() - 0.5) * h * (0.16 - layer * 0.03);
        const cx = x - (w / steps) / 2;
        const cy = baseY + (r() - 0.6) * h * (0.18 - layer * 0.03);
        d += ` Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)}`;
      }
      d += ` L${w} ${h} Z`;
      const opacity = 0.22 + layer * 0.22;
      hills += `<path d="${d}" fill="${p[3]}" opacity="${opacity}"/>`;
    }
    let extras = '';
    const sunX = w * (0.2 + r() * 0.6);
    const sunY = h * (0.18 + r() * 0.18);
    const sunR = 35 + r() * 70;
    if (type === 'night') {
      for (let i = 0; i < 38; i++) {
        extras += `<circle cx="${(r() * w).toFixed(1)}" cy="${(r() * h * 0.55).toFixed(1)}" r="${(r() * 1.8 + 0.5).toFixed(1)}" fill="#fff" opacity="${(0.25 + r() * 0.65).toFixed(2)}"/>`;
      }
      extras += `<circle cx="${sunX}" cy="${sunY}" r="${(sunR * 0.7).toFixed(1)}" fill="#f6ead0" opacity=".88"/><circle cx="${sunX}" cy="${sunY}" r="${(sunR * 1.7).toFixed(1)}" fill="#f6ead0" opacity=".08"/>`;
    } else if (type === 'city') {
      extras += `<circle cx="${sunX}" cy="${sunY}" r="${sunR}" fill="#fff8ec" opacity=".8"/>`;
      let x = 0;
      while (x < w) {
        const bw = 18 + r() * 44;
        const bh = h * (0.1 + r() * 0.3);
        extras += `<rect x="${x.toFixed(1)}" y="${(h * 0.72 - bh).toFixed(1)}" width="${bw.toFixed(1)}" height="${(bh + h * 0.2).toFixed(1)}" fill="${p[3]}" opacity=".38"/>`;
        for (let wy = h * 0.72 - bh + 12; wy < h * 0.7; wy += 18) {
          for (let wx = x + 5; wx < x + bw - 4; wx += 12) {
            if (r() > 0.45) extras += `<rect x="${wx.toFixed(1)}" y="${wy.toFixed(1)}" width="3" height="5" rx="1" fill="${p[0]}" opacity=".7"/>`;
          }
        }
        x += bw + 6 + r() * 14;
      }
    } else {
      extras += `<circle cx="${sunX}" cy="${sunY}" r="${sunR}" fill="#fff5df" opacity=".82"/><circle cx="${sunX}" cy="${sunY}" r="${(sunR * 2.1).toFixed(1)}" fill="#fff5df" opacity=".09"/>`;
      if (type === 'field') {
        for (let i = 0; i < 50; i++) {
          const gx = r() * w;
          const gy = h * 0.6 + r() * h * 0.38;
          extras += `<path d="M${gx.toFixed(1)} ${gy.toFixed(1)} q ${(r() * 10 - 5).toFixed(1)} ${(-10 - r() * 20).toFixed(1)} ${(r() * 16 - 8).toFixed(1)} ${(-18 - r() * 22).toFixed(1)}" stroke="${p[3]}" stroke-width="1.2" opacity=".26" fill="none"/>`;
        }
      }
    }
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
      <defs>
        <linearGradient id="${id}sky" x1="0" y1="0" x2="0.3" y2="1">
          <stop stop-color="${p[0]}"/><stop offset=".5" stop-color="${p[1]}"/><stop offset="1" stop-color="${p[2]}"/>
        </linearGradient>
        <linearGradient id="${id}mist" x1="0" y1="0" x2="0" y2="1">
          <stop stop-color="#ffffff" stop-opacity=".22"/><stop offset="1" stop-color="#ffffff" stop-opacity="0"/>
        </linearGradient>
        <filter id="${id}grain"><feTurbulence type="fractalNoise" baseFrequency=".8" numOctaves="2" stitchTiles="stitch"/><feColorMatrix type="saturate" values="0"/><feComponentTransfer><feFuncA type="linear" slope=".06"/></feComponentTransfer></filter>
        <filter id="${id}soft"><feGaussianBlur stdDeviation="12"/></filter>
      </defs>
      <rect width="${w}" height="${h}" fill="url(#${id}sky)"/>
      <ellipse cx="${w * 0.5}" cy="${h * 0.4}" rx="${w * 0.55}" ry="${h * 0.3}" fill="url(#${id}mist)" filter="url(#${id}soft)"/>
      ${extras}
      <g filter="url(#${id}soft)" opacity=".26"><rect y="${h * 0.55}" width="${w}" height="${h * 0.45}" fill="${p[2]}"/></g>
      ${hills}
      <rect width="${w}" height="${h}" filter="url(#${id}grain)" opacity=".5"/>
    </svg>`;
    return svgToData(svg);
  }

  function avatar(name, index = 0) {
    const r = rng(name + index);
    const combos = [
      ['#8e7ab5', '#d9a7c7', '#f4d9e2'],
      ['#5b7a8c', '#9bb8b2', '#e3ddd0'],
      ['#9c6b5e', '#dda188', '#f4dfc7'],
      ['#4e5f7a', '#7f8fa9', '#d8dfe7'],
      ['#7e6b8f', '#c2a7b3', '#efe2e2'],
      ['#617d6f', '#a9bfae', '#ede9d8'],
      ['#a67563', '#d5b29d', '#f3e8dd'],
      ['#61577d', '#a294b8', '#e4deee']
    ];
    const p = combos[index % combos.length];
    const ch = (name || '?').slice(-1);
    const id = 'a' + hash(name + index);
    const cx1 = 110 + r() * 90;
    const cy1 = 100 + r() * 80;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="320" viewBox="0 0 320 320">
      <defs>
        <linearGradient id="${id}g" x1="0" y1="0" x2="1" y2="1"><stop stop-color="${p[0]}"/><stop offset="1" stop-color="${p[1]}"/></linearGradient>
        <filter id="${id}b"><feGaussianBlur stdDeviation="22"/></filter>
      </defs>
      <rect width="320" height="320" fill="url(#${id}g)"/>
      <circle cx="${cx1}" cy="${cy1}" r="110" fill="${p[2]}" opacity=".35" filter="url(#${id}b)"/>
      <circle cx="245" cy="255" r="100" fill="#fff" opacity=".08"/>
      <path d="M-20 250 Q 90 185 170 245 T 350 235 V340 H-20Z" fill="${p[2]}" opacity=".12"/>
      <text x="160" y="204" text-anchor="middle" font-family="'Songti SC', 'Noto Serif SC', Georgia, serif" font-size="${ch.length > 1 ? 108 : 146}" fill="#fff" fill-opacity=".92">${escapeXml(ch)}</text>
      <rect width="320" height="320" fill="none" stroke="#fff" stroke-opacity=".18"/>
    </svg>`;
    return svgToData(svg);
  }

  function cover(title, index = 0) {
    const r = rng(title + index);
    const sets = [
      ['#1b2033', '#4f5d83', '#d6a38d'],
      ['#272033', '#6c4b66', '#e3b39a'],
      ['#142b2b', '#416b62', '#d8c79f'],
      ['#282527', '#785d51', '#e9c5a6']
    ];
    const p = sets[index % sets.length];
    const id = 'c' + hash(title + index);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600" viewBox="0 0 600 600">
      <defs>
        <linearGradient id="${id}g" x1="0" y1="0" x2="1" y2="1"><stop stop-color="${p[0]}"/><stop offset=".55" stop-color="${p[1]}"/><stop offset="1" stop-color="${p[2]}"/></linearGradient>
        <filter id="${id}blur"><feGaussianBlur stdDeviation="58"/></filter>
      </defs>
      <rect width="600" height="600" fill="${p[0]}"/>
      <circle cx="${120 + r() * 360}" cy="${120 + r() * 280}" r="${140 + r() * 150}" fill="${p[2]}" opacity=".5" filter="url(#${id}blur)"/>
      <circle cx="${r() * 600}" cy="${300 + r() * 250}" r="${120 + r() * 160}" fill="${p[1]}" opacity=".7" filter="url(#${id}blur)"/>
      <rect y="430" width="600" height="170" fill="url(#${id}g)" opacity=".45"/>
      <circle cx="300" cy="300" r="236" fill="none" stroke="#fff" stroke-opacity=".16"/>
      <circle cx="300" cy="300" r="282" fill="none" stroke="#fff" stroke-opacity=".07"/>
      <text x="300" y="295" text-anchor="middle" font-family="Georgia, 'Songti SC', serif" font-size="42" fill="#fff" opacity=".88">${escapeXml(title.slice(0, 1))}</text>
      <text x="300" y="338" text-anchor="middle" font-family="'PingFang SC', sans-serif" font-size="13" letter-spacing="5" fill="#fff" opacity=".55">TART SOUND</text>
    </svg>`;
    return svgToData(svg);
  }

  function escapeXml(str) {
    return String(str).replace(/[<>&'"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c]));
  }

  window.TP = window.TP || {};
  window.TP.art = { scene, avatar, cover, svgToData };
})();
