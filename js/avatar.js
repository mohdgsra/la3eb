// Random cartoon ANIMAL avatars for the competitors (drawn in SVG, no photos needed).
// Stored as "gen:<seed>" so the same avatar comes back every time.

const BG = ['#173f22', '#12324a', '#3a1d4a', '#4a2a12', '#1d3a3a', '#2a2a40', '#3a1420'];

function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 10000) / 10000; };
}
export function randomSeed() { return Math.floor(Math.random() * 1e9) + 1; }

const eyes = (y = 46, gap = 9, r = 3.4) => `<circle cx="${50 - gap}" cy="${y}" r="${r}" fill="#1a1a1a"/><circle cx="${50 + gap}" cy="${y}" r="${r}" fill="#1a1a1a"/><circle cx="${50 - gap + 1.2}" cy="${y - 1.2}" r="1.1" fill="#fff"/><circle cx="${50 + gap + 1.2}" cy="${y - 1.2}" r="1.1" fill="#fff"/>`;
const smile = (y = 60, w = 6) => `<path d="M${50 - w} ${y}q${w} ${w * .8} ${w * 2} 0" stroke="#3a1d12" stroke-width="2.2" fill="none" stroke-linecap="round"/>`;
const cheeks = (y = 55) => `<circle cx="34" cy="${y}" r="4" fill="#ff7b8a" opacity=".45"/><circle cx="66" cy="${y}" r="4" fill="#ff7b8a" opacity=".45"/>`;

const ANIMALS = {
  lion: { name: 'أسد', draw: () => `
    <g fill="#c4741f">${Array.from({ length: 14 }, (_, i) => { const a = i / 14 * Math.PI * 2; return `<circle cx="${50 + Math.cos(a) * 25}" cy="${48 + Math.sin(a) * 25}" r="10"/>`; }).join('')}</g>
    <circle cx="50" cy="48" r="22" fill="#f2b84b"/><circle cx="34" cy="31" r="6" fill="#f2b84b"/><circle cx="66" cy="31" r="6" fill="#f2b84b"/>
    <ellipse cx="50" cy="57" rx="11" ry="8" fill="#ffe3a8"/>${eyes(45)}<path d="M46 53h8l-4 4z" fill="#5a2a12"/>${smile(59, 5)}` },
  tiger: { name: 'نمر', draw: () => `
    <circle cx="31" cy="29" r="8" fill="#f08a24"/><circle cx="69" cy="29" r="8" fill="#f08a24"/><circle cx="31" cy="29" r="4" fill="#ffd9b0"/><circle cx="69" cy="29" r="4" fill="#ffd9b0"/>
    <circle cx="50" cy="48" r="23" fill="#f08a24"/>
    <path d="M50 26v8M43 27l2 7M57 27l-2 7M28 44h7M28 51h6M72 44h-7M72 51h-6" stroke="#2a1a10" stroke-width="2.6" stroke-linecap="round"/>
    <ellipse cx="50" cy="57" rx="12" ry="9" fill="#fff3e0"/>${eyes(45)}<path d="M46 53h8l-4 4z" fill="#2a1a10"/>${smile(59, 5)}` },
  bear: { name: 'دب', draw: () => `
    <circle cx="30" cy="29" r="9" fill="#8a5a36"/><circle cx="70" cy="29" r="9" fill="#8a5a36"/><circle cx="30" cy="29" r="5" fill="#c08a62"/><circle cx="70" cy="29" r="5" fill="#c08a62"/>
    <circle cx="50" cy="49" r="23" fill="#8a5a36"/><ellipse cx="50" cy="58" rx="12" ry="9" fill="#d9a77b"/>
    ${eyes(45)}<ellipse cx="50" cy="54" rx="4.5" ry="3.2" fill="#2a1a10"/>${smile(60, 4)}` },
  panda: { name: 'باندا', draw: () => `
    <circle cx="30" cy="29" r="9" fill="#1d1d1d"/><circle cx="70" cy="29" r="9" fill="#1d1d1d"/>
    <circle cx="50" cy="49" r="23" fill="#fafafa"/>
    <ellipse cx="41" cy="46" rx="6" ry="7.5" fill="#1d1d1d" transform="rotate(-20 41 46)"/><ellipse cx="59" cy="46" rx="6" ry="7.5" fill="#1d1d1d" transform="rotate(20 59 46)"/>
    <circle cx="41" cy="46" r="2.4" fill="#fff"/><circle cx="59" cy="46" r="2.4" fill="#fff"/>
    <ellipse cx="50" cy="55" rx="4" ry="3" fill="#1d1d1d"/>${smile(60, 4)}${cheeks(57)}` },
  fox: { name: 'ثعلب', draw: () => `
    <path d="M26 40l4-22 14 12zM74 40l-4-22-14 12z" fill="#e8662a"/><path d="M29 36l2-12 8 7zM71 36l-2-12-8 7z" fill="#3a1a10"/>
    <path d="M26 42c0-14 11-20 24-20s24 6 24 20c0 10-9 22-24 27-15-5-24-17-24-27z" fill="#e8662a"/>
    <path d="M30 50c6 2 12 8 20 19 8-11 14-17 20-19 0 8-9 16-20 20-11-4-20-12-20-20z" fill="#fff6ec"/>
    ${eyes(45, 10, 3)}<ellipse cx="50" cy="62" rx="3.5" ry="2.6" fill="#1a1a1a"/>` },
  cat: { name: 'قطة', draw: () => `
    <path d="M28 38l2-17 13 9zM72 38l-2-17-13 9z" fill="#9aa0a8"/><path d="M31 34l1-9 7 5zM69 34l-1-9-7 5z" fill="#ffb3c0"/>
    <circle cx="50" cy="49" r="22" fill="#9aa0a8"/>
    <path d="M44 28l2 7M50 27v8M56 28l-2 7" stroke="#6b7078" stroke-width="2.4" stroke-linecap="round"/>
    <ellipse cx="41" cy="47" rx="3.4" ry="4.4" fill="#2a8a3a"/><ellipse cx="59" cy="47" rx="3.4" ry="4.4" fill="#2a8a3a"/><ellipse cx="41" cy="47" rx="1.2" ry="3.6" fill="#111"/><ellipse cx="59" cy="47" rx="1.2" ry="3.6" fill="#111"/>
    <path d="M47 54h6l-3 3z" fill="#ff7b8a"/><path d="M50 57q-3 4-6 2M50 57q3 4 6 2" stroke="#3a1d12" stroke-width="1.8" fill="none"/>
    <path d="M30 55h11M30 59l11-2M70 55H59M70 59l-11-2" stroke="#ffffffaa" stroke-width="1.2"/>` },
  dog: { name: 'كلب', draw: () => `
    <ellipse cx="27" cy="45" rx="8" ry="16" fill="#6b4226" transform="rotate(15 27 45)"/><ellipse cx="73" cy="45" rx="8" ry="16" fill="#6b4226" transform="rotate(-15 73 45)"/>
    <circle cx="50" cy="48" r="21" fill="#d9a066"/><ellipse cx="58" cy="44" rx="8" ry="9" fill="#fff1dc"/>
    <ellipse cx="50" cy="59" rx="11" ry="8" fill="#fff1dc"/>${eyes(45)}<ellipse cx="50" cy="55" rx="5" ry="3.6" fill="#1a1a1a"/>
    <path d="M50 58v3" stroke="#1a1a1a" stroke-width="1.8"/><path d="M47 62q3 5 6 0" fill="#ff7b8a"/>` },
  rabbit: { name: 'أرنب', draw: () => `
    <ellipse cx="40" cy="18" rx="6" ry="16" fill="#f1f1f1"/><ellipse cx="60" cy="18" rx="6" ry="16" fill="#f1f1f1"/><ellipse cx="40" cy="19" rx="3" ry="11" fill="#ffb3c0"/><ellipse cx="60" cy="19" rx="3" ry="11" fill="#ffb3c0"/>
    <circle cx="50" cy="50" r="21" fill="#f1f1f1"/>${eyes(47)}${cheeks(56)}
    <path d="M47 54h6l-3 3z" fill="#ff7b8a"/><path d="M50 57q-3 4-6 2M50 57q3 4 6 2" stroke="#3a1d12" stroke-width="1.8" fill="none"/><rect x="47" y="60" width="6" height="5" rx="1" fill="#fff" stroke="#ccc"/>` },
  monkey: { name: 'قرد', draw: () => `
    <circle cx="26" cy="48" r="8" fill="#7a4a2a"/><circle cx="74" cy="48" r="8" fill="#7a4a2a"/><circle cx="26" cy="48" r="4.5" fill="#f2c9a0"/><circle cx="74" cy="48" r="4.5" fill="#f2c9a0"/>
    <circle cx="50" cy="47" r="22" fill="#7a4a2a"/>
    <path d="M50 34c-6-5-15-3-17 5-3 8 2 16 4 18h26c2-2 7-10 4-18-2-8-11-10-17-5z" fill="#f2c9a0"/>
    <ellipse cx="50" cy="59" rx="13" ry="9" fill="#f2c9a0"/>${eyes(45, 7)}<circle cx="47" cy="55" r="1.2" fill="#3a1d12"/><circle cx="53" cy="55" r="1.2" fill="#3a1d12"/>${smile(61, 6)}` },
  owl: { name: 'بومة', draw: () => `
    <path d="M30 32l4-12 8 9zM70 32l-4-12-8 9z" fill="#7a5a3a"/>
    <ellipse cx="50" cy="50" rx="23" ry="24" fill="#7a5a3a"/><ellipse cx="50" cy="56" rx="14" ry="15" fill="#d9b98a"/>
    <circle cx="41" cy="43" r="9" fill="#fff"/><circle cx="59" cy="43" r="9" fill="#fff"/><circle cx="41" cy="43" r="5" fill="#f4b400"/><circle cx="59" cy="43" r="5" fill="#f4b400"/><circle cx="41" cy="43" r="2.6" fill="#111"/><circle cx="59" cy="43" r="2.6" fill="#111"/>
    <path d="M46 50h8l-4 7z" fill="#f08a24"/>` },
  frog: { name: 'ضفدع', draw: () => `
    <circle cx="36" cy="31" r="10" fill="#5cbf3a"/><circle cx="64" cy="31" r="10" fill="#5cbf3a"/><circle cx="36" cy="31" r="6" fill="#fff"/><circle cx="64" cy="31" r="6" fill="#fff"/><circle cx="37" cy="31" r="3" fill="#111"/><circle cx="63" cy="31" r="3" fill="#111"/>
    <ellipse cx="50" cy="52" rx="25" ry="19" fill="#5cbf3a"/>${cheeks(56)}
    <path d="M34 54q16 12 32 0" stroke="#1e5a12" stroke-width="2.6" fill="none" stroke-linecap="round"/><circle cx="46" cy="47" r="1.2" fill="#1e5a12"/><circle cx="54" cy="47" r="1.2" fill="#1e5a12"/>` },
  koala: { name: 'كوالا', draw: () => `
    <circle cx="27" cy="36" r="12" fill="#8e9aa3"/><circle cx="73" cy="36" r="12" fill="#8e9aa3"/><circle cx="27" cy="36" r="7" fill="#e6e9ec"/><circle cx="73" cy="36" r="7" fill="#e6e9ec"/>
    <circle cx="50" cy="50" r="22" fill="#8e9aa3"/>${eyes(46, 10, 3)}
    <ellipse cx="50" cy="55" rx="6" ry="8.5" fill="#2a2a30"/>${smile(66, 4)}` },
  penguin: { name: 'بطريق', draw: () => `
    <ellipse cx="50" cy="49" rx="23" ry="24" fill="#1f2530"/>
    <path d="M50 34c-8-6-19-1-18 10 1 10 8 19 18 22 10-3 17-12 18-22 1-11-10-16-18-10z" fill="#fff"/>
    ${eyes(46, 7, 3)}<path d="M44 52h12l-6 6z" fill="#f4a300"/>${cheeks(55)}` },
  elephant: { name: 'فيل', draw: () => `
    <ellipse cx="25" cy="46" rx="13" ry="17" fill="#8fa3b5"/><ellipse cx="75" cy="46" rx="13" ry="17" fill="#8fa3b5"/><ellipse cx="25" cy="46" rx="8" ry="11" fill="#e8b8c4"/><ellipse cx="75" cy="46" rx="8" ry="11" fill="#e8b8c4"/>
    <circle cx="50" cy="46" r="21" fill="#a3b6c7"/>${eyes(42, 9, 3)}
    <path d="M45 50c0 10 2 16-3 20 4 2 9-1 10-6 1-5 2-9 3-14z" fill="#a3b6c7" stroke="#8fa3b5" stroke-width="1.5"/>${cheeks(51)}` },
  wolf: { name: 'ذئب', draw: () => `
    <path d="M27 38l3-19 13 10zM73 38l-3-19-13 10z" fill="#6f7782"/><path d="M30 34l2-10 7 6zM70 34l-2-10-7 6z" fill="#d7dbe0"/>
    <path d="M26 44c0-14 11-20 24-20s24 6 24 20c0 12-10 22-24 26-14-4-24-14-24-26z" fill="#6f7782"/>
    <path d="M38 52c4 0 8 3 12 15 4-12 8-15 12-15 0 9-6 15-12 18-6-3-12-9-12-18z" fill="#eef0f2"/>
    <ellipse cx="41" cy="45" rx="3.2" ry="3.6" fill="#f4c430"/><ellipse cx="59" cy="45" rx="3.2" ry="3.6" fill="#f4c430"/><circle cx="41" cy="45" r="1.6" fill="#111"/><circle cx="59" cy="45" r="1.6" fill="#111"/>
    <ellipse cx="50" cy="58" rx="4" ry="3" fill="#1a1a1a"/>` },
};
const KEYS = Object.keys(ANIMALS);

export function animalOf(seed) { return ANIMALS[KEYS[(seed >>> 0) % KEYS.length]]; }

export function avatarSVG(seed, shirt = '#ff8a1f') {
  const r = rng(seed);
  const a = animalOf(seed);
  const bg = BG[Math.floor(r() * BG.length)];
  const number = 1 + Math.floor(r() * 30);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
  <rect width="100" height="100" fill="${bg}"/>
  <circle cx="50" cy="44" r="40" fill="#ffffff" opacity=".06"/>
  <path d="M12 100c3-17 17-26 38-26s35 9 38 26z" fill="${shirt}"/>
  <path d="M40 75l10 8 10-8" fill="none" stroke="#fff" stroke-width="3"/>
  <text x="50" y="97" font-family="Arial" font-weight="900" font-size="12" fill="#fff" text-anchor="middle" opacity=".9">${number}</text>
  ${a.draw()}
</svg>`;
}

export function avatarURL(seed, shirt) {
  return 'data:image/svg+xml;utf8,' + encodeURIComponent(avatarSVG(seed, shirt));
}

// value is a photo data-URL, "gen:<seed>", or empty
export function avatarSrc(value, color) {
  if (value && value.startsWith('gen:')) return avatarURL(+value.slice(4), color);
  return value || '';
}
