// Generates the original 小柠檬 emoji pack under assets/emoji/packs/lemon-original.
// All artwork is hand-authored SVG geometry for this project (MIT), no third-party
// or WeChat proprietary artwork is downloaded, traced, or bundled.
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const packDir = join(root, 'assets/emoji/packs/lemon-original');
const FONT = "'Microsoft YaHei','PingFang SC','Noto Sans CJK SC',sans-serif";
const INK = '#5b3714';

const svg = (defs, body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160" width="160" height="160">${defs ? `<defs>${defs}</defs>` : ''}${body}</svg>\n`;

const faceDefs = `
<radialGradient id="fg" cx="36%" cy="28%" r="82%"><stop offset="0" stop-color="#fff5bd"/><stop offset=".55" stop-color="#ffd65c"/><stop offset="1" stop-color="#f3a926"/></radialGradient>`;
const lemonDefs = `
<linearGradient id="lg" x1="15%" y1="5%" x2="85%" y2="100%"><stop offset="0" stop-color="#fff27a"/><stop offset=".5" stop-color="#ffd645"/><stop offset="1" stop-color="#ffb220"/></linearGradient>
<linearGradient id="leaf" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#8ee777"/><stop offset="1" stop-color="#22a45b"/></linearGradient>`;

function face(expression) {
  const body = `<circle cx="80" cy="80" r="56" fill="url(#fg)" stroke="${INK}" stroke-width="5"/>
<ellipse cx="60" cy="47" rx="22" ry="10" fill="#fff" opacity=".34" transform="rotate(-18 60 47)"/>
<circle cx="43" cy="96" r="9" fill="#ff8a8a" opacity=".48"/><circle cx="117" cy="96" r="9" fill="#ff8a8a" opacity=".48"/>`;
  const eye = (cx, cy = 74, rx = 5.6, ry = 7.8) =>
    `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="#4a2b12"/><circle cx="${cx - 1.8}" cy="${cy - 2.6}" r="2" fill="#fff"/>`;
  const heart = (cx, cy, s) =>
    `<path d="M${cx} ${cy + 8 * s} C${cx - 15 * s} ${cy - 3 * s} ${cx - 7 * s} ${cy - 15 * s} ${cx} ${cy - 7 * s} C${cx + 7 * s} ${cy - 15 * s} ${cx + 15 * s} ${cy - 3 * s} ${cx} ${cy + 8 * s}Z" fill="#ff4b6e" stroke="#a82440" stroke-width="2.2"/>`;
  switch (expression) {
    case 'smile':
      return svg(faceDefs, `<g>${body}${eye(62)}${eye(98)}<path d="M66 96 Q80 110 94 96" fill="none" stroke="#5b2d12" stroke-width="4.2" stroke-linecap="round"/></g>`);
    case 'grin':
      return svg(faceDefs, `<g>${body}<path d="M51 73 Q61 60 71 73" fill="none" stroke="#4a2b12" stroke-width="5" stroke-linecap="round"/><path d="M89 73 Q99 60 109 73" fill="none" stroke="#4a2b12" stroke-width="5" stroke-linecap="round"/><path d="M55 91 Q80 120 105 91Z" fill="#6a2a1c" stroke="#4a2b12" stroke-width="4" stroke-linejoin="round"/><path d="M60 93 Q80 103 100 93Z" fill="#fff"/><path d="M70 108 Q80 100 90 108 Q80 118 70 108Z" fill="#ff7a92"/></g>`);
    case 'love':
      return svg(faceDefs, `<g>${body}${heart(62, 72, 1.15)}${heart(99, 72, 1.15)}<path d="M64 98 Q80 113 96 98" fill="none" stroke="#5b2d12" stroke-width="4.2" stroke-linecap="round"/><path d="M127 47 l4 -10 l4 10 l10 4 l-10 4 l-4 10 l-4 -10 l-10 -4Z" fill="#ff8aa2"/></g>`);
    case 'wow':
      return svg(faceDefs, `<g>${body}<path d="M50 56 Q60 49 70 54" fill="none" stroke="#6c431d" stroke-width="3.6" stroke-linecap="round"/><path d="M100 54 Q110 49 120 56" fill="none" stroke="#6c431d" stroke-width="3.6" stroke-linecap="round"/><circle cx="62" cy="74" r="9" fill="#fff" stroke="#4a2b12" stroke-width="3"/><circle cx="98" cy="74" r="9" fill="#fff" stroke="#4a2b12" stroke-width="3"/><circle cx="62" cy="75" r="4.3" fill="#4a2b12"/><circle cx="98" cy="75" r="4.3" fill="#4a2b12"/><ellipse cx="80" cy="105" rx="8" ry="10.5" fill="#6a2b1a"/><ellipse cx="80" cy="109.5" rx="4.8" ry="4.5" fill="#ff8399"/></g>`);
    case 'sad':
      return svg(faceDefs, `<g>${body}<path d="M50 60 Q60 53 69 58" fill="none" stroke="#6c431d" stroke-width="3.6" stroke-linecap="round"/><path d="M100 58 Q110 53 120 60" fill="none" stroke="#6c431d" stroke-width="3.6" stroke-linecap="round"/><ellipse cx="62" cy="76" rx="8.2" ry="10.5" fill="#4a2b12"/><ellipse cx="98" cy="76" rx="8.2" ry="10.5" fill="#4a2b12"/><circle cx="59.5" cy="72" r="2.5" fill="#fff"/><circle cx="95" cy="72" r="2.5" fill="#fff"/><circle cx="65" cy="76" r="2.8" fill="#fff"/><circle cx="101" cy="76" r="2.8" fill="#fff"/><path d="M69 105 Q80 94 91 105" fill="none" stroke="#5b2d12" stroke-width="4.2" stroke-linecap="round"/><path d="M44 84 Q38 95 44 100 Q51 95 44 84Z" fill="#6fc9ff" stroke="#2f8dcc" stroke-width="2"/></g>`);
    case 'cry':
      return svg(faceDefs, `<g>${body}<path d="M50 69 Q60 78 71 68" fill="none" stroke="#4a2b12" stroke-width="5" stroke-linecap="round"/><path d="M90 68 Q101 78 110 69" fill="none" stroke="#4a2b12" stroke-width="5" stroke-linecap="round"/><path d="M53 79 Q44 97 54 103 Q65 96 53 79Z" fill="#6fc9ff" stroke="#2f8dcc" stroke-width="2.2"/><path d="M107 79 Q97 96 107 103 Q118 96 107 79Z" fill="#6fc9ff" stroke="#2f8dcc" stroke-width="2.2"/><ellipse cx="80" cy="103" rx="17" ry="14" fill="#6a2a1c" stroke="#4a2b12" stroke-width="3.5"/><path d="M70 111 Q80 103 90 111 Q80 120 70 111Z" fill="#ff7a92"/></g>`);
    case 'angry':
      return svg(faceDefs, `<g>${body}<path d="M49 57 L70 68" stroke="#4a2b12" stroke-width="5.2" stroke-linecap="round"/><path d="M111 57 L90 68" stroke="#4a2b12" stroke-width="5.2" stroke-linecap="round"/>${eye(62, 76, 5.4, 6.8)}${eye(98, 76, 5.4, 6.8)}<path d="M67 107 Q80 94 93 107" fill="none" stroke="#5b2d12" stroke-width="4.4" stroke-linecap="round"/><path d="M123 38 L131 38 L131 46 M131 38 Q123 48 121 56" fill="none" stroke="#ff5a4f" stroke-width="3.4" stroke-linecap="round"/><path d="M35 38 L27 38 L27 46 M27 38 Q35 48 37 56" fill="none" stroke="#ff5a4f" stroke-width="3.4" stroke-linecap="round"/></g>`);
    case 'sleepy':
      return svg(faceDefs, `<g>${body}<path d="M52 74 Q62 82 72 74" fill="none" stroke="#4a2b12" stroke-width="4.4" stroke-linecap="round"/><path d="M88 74 Q98 82 108 74" fill="none" stroke="#4a2b12" stroke-width="4.4" stroke-linecap="round"/><ellipse cx="80" cy="100" rx="7.5" ry="9" fill="#6a2b1a"/><circle cx="78" cy="104" r="3.6" fill="#ff8399"/><path d="M118 39 h11 l-11 13 h12" fill="none" stroke="#5b87cd" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><path d="M131 24 h8 l-8 10 h9" fill="none" stroke="#7da7df" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/></g>`);
    default:
      return svg(faceDefs, body);
  }
}

function lemon(facePart, extra = '') {
  return `${extra}<g transform="translate(0 -12)">
<path d="M92 38 C97 15 120 6 143 12 C136 33 116 45 92 38Z" fill="url(#leaf)" stroke="#1f6b3c" stroke-width="4" stroke-linejoin="round"/>
<path d="M95 37 Q116 27 134 16" fill="none" stroke="#1f6b3c" stroke-width="2.5" stroke-linecap="round"/>
<path d="M38 55 C52 36 108 36 122 55 C140 79 130 116 108 131 C88 144 66 143 48 131 C24 115 20 79 38 55Z" fill="url(#lg)" stroke="#7a5512" stroke-width="5" stroke-linejoin="round"/>
<ellipse cx="58" cy="64" rx="18" ry="8" fill="#fff" opacity=".34" transform="rotate(-24 58 64)"/>
<circle cx="42" cy="99" r="9" fill="#ff8d8d" opacity=".46"/><circle cx="118" cy="99" r="9" fill="#ff8d8d" opacity=".46"/>
${facePart}</g>`;
}

function caption(text, color = INK, y = 132) {
  const width = Math.min(126, Math.max(72, [...text].length * 21 + 28));
  const x = 80 - width / 2;
  return `<g><rect x="${x}" y="${y}" width="${width}" height="27" rx="13.5" fill="#fffdf7" stroke="#6b4713" stroke-width="2.4"/><text x="80" y="${y + 19.7}" text-anchor="middle" font-family="${FONT}" font-size="18.5" font-weight="900" fill="${color}">${text}</text></g>`;
}

function mascotSticker(expression, captionText) {
  const dot = '<circle cx="0" cy="0" r="4.4" fill="#4a2b12"/><circle cx="-1.5" cy="-1.5" r="1.3" fill="#fff"/>';
  let f = `<g transform="translate(80 86)">${dot.replace('0 0', '-18 0')}${dot.replace('0 0', '17 0')}<path d="M62 96 Q80 111 98 96" fill="none" stroke="#5b2d12" stroke-width="4.2" stroke-linecap="round"/></g>`;
  let extra = '';
  switch (expression) {
    case 'hello':
      extra = `<g transform="translate(129 61) rotate(18)"><path d="M-10 8 Q-16 -8 -4 -12 Q-2 -22 6 -20 Q15 -23 15 -11 Q27 -6 21 6 Q20 16 8 16 L-4 16Z" fill="#ffe6ad" stroke="#7a5512" stroke-width="3" stroke-linejoin="round"/><path d="M-15 -4 Q-5 -10 2 -7" fill="none" stroke="#c58a36" stroke-width="2" stroke-linecap="round"/><path d="M22 -7 Q31 -2 29 7" fill="none" stroke="#c58a36" stroke-width="2" stroke-linecap="round"/></g><path d="M123 42 l3 -8 l3 8 l8 3 l-8 3 l-3 8 l-3 -8 l-8 -3Z" fill="#ffb04c"/>`;
      f = `<g transform="translate(80 86)">${dot.replace('0 0', '-18 -1')}${dot.replace('0 0', '17 -1')}<path d="M64 96 Q80 111 96 96" fill="none" stroke="#5b2d12" stroke-width="4.2" stroke-linecap="round"/></g>`;
      break;
    case 'ok':
      extra = `<circle cx="125" cy="86" r="19" fill="#2fc779" stroke="#16784a" stroke-width="3.5"/><path d="M116 86 l7 7 l13 -14" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>`;
      break;
    case 'thanks':
      extra = `<path d="M125 110 C111 99 117 89 125 95 C133 89 139 99 125 110Z" fill="#ff617d" stroke="#a82440" stroke-width="2.5"/><path d="M119 57 Q114 48 121 46" fill="none" stroke="#5b2d12" stroke-width="4" stroke-linecap="round"/><path d="M101 57 Q96 48 103 46" fill="none" stroke="#5b2d12" stroke-width="4" stroke-linecap="round"/>`;
      f = `<g transform="translate(80 86)"><path d="M-30 0 Q-21 -13 -11 0" fill="none" stroke="#4a2b12" stroke-width="4.6" stroke-linecap="round"/><path d="M11 0 Q21 -13 30 0" fill="none" stroke="#4a2b12" stroke-width="4.6" stroke-linecap="round"/><path d="M-13 12 Q0 26 13 12" fill="none" stroke="#5b2d12" stroke-width="4.2" stroke-linecap="round"/></g>`;
      break;
    case 'cheer':
      extra = `<path d="M31 69 Q80 46 131 68" fill="none" stroke="#ff5d7e" stroke-width="12" stroke-linecap="round"/><path d="M40 66 Q80 49 122 66" fill="none" stroke="#ffb3c2" stroke-width="2.5" stroke-dasharray="5 6" stroke-linecap="round"/><g transform="translate(132 48) rotate(-10)"><rect x="-12" y="-7" width="24" height="23" rx="8" fill="#ffe1a7" stroke="#7a5512" stroke-width="3"/><path d="M-8 -8 Q-10 -20 0 -23 Q10 -21 8 -8Z" fill="#ffe1a7" stroke="#7a5512" stroke-width="3"/><path d="M-5 -6 L-5 8 M2 -7 L2 9" stroke="#c58a36" stroke-width="2" stroke-linecap="round"/></g>`;
      f = `<g transform="translate(80 86)">${dot.replace('0 0', '-18 0')}${dot.replace('0 0', '17 0')}<path d="M-20 17 Q0 35 20 17" fill="#6a2a1c" stroke="#4a2b12" stroke-width="3.4" stroke-linejoin="round"/><path d="M-11 24 Q0 19 11 24 Q0 31 -11 24Z" fill="#ff8296"/></g>`;
      break;
    case 'offwork':
      extra = `<g transform="translate(80 82)"><path d="M-27 -7 Q-14 -11 0 -8 Q14 -11 27 -7 L24 7 Q11 5 0 9 Q-11 5 -24 7Z" fill="#222e3d" stroke="#101821" stroke-width="3"/><path d="M-20 -3 L-7 -5" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".75"/><path d="M8 -4 L22 -2" stroke="#fff" stroke-width="2.5" stroke-linecap="round" opacity=".55"/></g>`;
      f = `<g transform="translate(80 86)"><path d="M-15 22 Q0 34 15 22" fill="none" stroke="#5b2d12" stroke-width="4.2" stroke-linecap="round"/></g>`;
      break;
    case 'fish':
      extra = `<g transform="translate(128 112) rotate(-12)"><path d="M-22 0 Q0 -17 17 0 Q0 17 -22 0Z" fill="#65c9f5" stroke="#1f6d9b" stroke-width="3"/><path d="M16 0 L30 -11 L30 11Z" fill="#65c9f5" stroke="#1f6d9b" stroke-width="3" stroke-linejoin="round"/><circle cx="-9" cy="-2" r="2.7" fill="#163d59"/><path d="M-1 -6 Q5 0 -1 6" fill="none" stroke="#2c89b7" stroke-width="2" stroke-linecap="round"/></g><path d="M28 98 q7 -10 12 0 M31 108 q8 -10 13 0" fill="none" stroke="#62c4ea" stroke-width="3" stroke-linecap="round"/>`;
      f = `<g transform="translate(80 86)">${dot.replace('0 0', '-18 -2')}${dot.replace('0 0', '17 -2')}<path d="M-10 18 Q0 24 10 18" fill="none" stroke="#5b2d12" stroke-width="4" stroke-linecap="round"/></g>`;
      break;
    case 'night':
      extra = `<path d="M35 58 Q75 17 122 42 L119 36 Q94 48 99 51 Q60 42 35 62Z" fill="#6c63cb" stroke="#3d3786" stroke-width="3.2" stroke-linejoin="round"/><path d="M120 40 Q135 40 135 48 Q125 49 120 40Z" fill="#fff3c4" stroke="#8e7d44" stroke-width="2"/><path d="M126 59 a12 12 0 1 0 8 18 a10 10 0 1 1 -8 -18Z" fill="#ffe782" stroke="#927323" stroke-width="2.2"/>`;
      f = `<g transform="translate(80 86)"><path d="M-30 0 Q-21 8 -12 0" fill="none" stroke="#4a2b12" stroke-width="4.3" stroke-linecap="round"/><path d="M11 0 Q20 8 29 0" fill="none" stroke="#4a2b12" stroke-width="4.3" stroke-linecap="round"/><ellipse cx="0" cy="18" rx="6.5" ry="8" fill="#6a2a1c"/></g>`;
      break;
    case 'speechless':
      extra = `<path d="M124 64 Q115 77 124 82 Q133 77 124 64Z" fill="#7bd2ff" stroke="#2f8dcc" stroke-width="2.2"/>`;
      f = `<g transform="translate(80 86)"><path d="M-30 0 L-12 0" stroke="#4a2b12" stroke-width="4.8" stroke-linecap="round"/><path d="M12 0 L30 0" stroke="#4a2b12" stroke-width="4.8" stroke-linecap="round"/><path d="M-10 21 L10 21" stroke="#5b2d12" stroke-width="4.2" stroke-linecap="round"/></g>`;
      break;
  }
  return svg(lemonDefs, lemon(f, extra) + caption(captionText));
}

function badge(expression) {
  const defs = `
<linearGradient id="bg1" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7fd9ff"/><stop offset="1" stop-color="#3d8bea"/></linearGradient>
<linearGradient id="bg2" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#55e6b3"/><stop offset="1" stop-color="#08b273"/></linearGradient>
<linearGradient id="bg3" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ff9b9b"/><stop offset="1" stop-color="#ff5f83"/></linearGradient>
<linearGradient id="bg4" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffd06e"/><stop offset="1" stop-color="#ff9550"/></linearGradient>
<linearGradient id="bg5" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#b7a1ff"/><stop offset="1" stop-color="#735be2"/></linearGradient>
<linearGradient id="bg6" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#bfd1df"/><stop offset="1" stop-color="#859db1"/></linearGradient>`;
  const txt = (t, size = 38, y = 100, fill = '#fff') =>
    `<text x="80" y="${y}" text-anchor="middle" font-family="${FONT}" font-size="${size}" font-weight="900" fill="${fill}" stroke="#ffffff" stroke-opacity=".22" stroke-width="1.5" paint-order="stroke">${t}</text>`;
  const shine = `<path d="M31 47 Q52 31 86 30" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".38"/>`;
  switch (expression) {
    case 'ok':
      return svg(defs, `<g transform="rotate(-4 80 80)"><rect x="15" y="35" width="130" height="92" rx="30" fill="url(#bg2)" stroke="#0b7a54" stroke-width="4.5"/><path d="M45 126 l-4 20 l25 -17Z" fill="url(#bg2)" stroke="#0b7a54" stroke-width="4.5" stroke-linejoin="round"/><rect x="22" y="42" width="116" height="78" rx="24" fill="none" stroke="#fff" stroke-opacity=".25" stroke-width="2" stroke-dasharray="5 5"/>${shine}${txt('好滴~', 40, 95)}<path d="M113 56 l4 -9 l4 9 l9 4 l-9 4 l-4 9 l-4 -9 l-9 -4Z" fill="#fff6a8"/></g>`);
    case 'received':
      return svg(defs, `<g transform="rotate(3 80 80)"><rect x="15" y="33" width="130" height="94" rx="28" fill="url(#bg1)" stroke="#215ba9" stroke-width="4.5"/><circle cx="40" cy="80" r="19" fill="#fff" opacity=".94"/><path d="M31 80 l7 7 l12 -13" fill="none" stroke="#2b8fe4" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>${shine}<text x="96" y="95" text-anchor="middle" font-family="${FONT}" font-size="36" font-weight="900" fill="#fff">收到</text><path d="M124 52 l5 -11 l5 11 l11 5 l-11 5 l-5 11 l-5 -11 l-11 -5Z" fill="#fff3a6"/></g>`);
    case 'thanks':
      return svg(defs, `<g transform="rotate(-3 80 80)"><path d="M80 148 C34 118 15 94 16 68 C17 43 49 31 80 55 C111 31 143 43 144 68 C145 94 126 118 80 148Z" fill="url(#bg3)" stroke="#a82e4a" stroke-width="4.5" stroke-linejoin="round"/>${shine}${txt('谢谢啦', 32, 96)}<circle cx="41" cy="56" r="5" fill="#fff3a8"/><circle cx="123" cy="48" r="3.5" fill="#fff3a8"/></g>`);
    case 'online':
      return svg(defs, `<g transform="rotate(2 80 80)"><path d="M26 46 Q26 28 44 28 L116 28 Q134 28 134 46 L134 96 Q134 114 116 114 L68 114 L41 137 L45 114 Q26 114 26 96Z" fill="url(#bg4)" stroke="#9c5616" stroke-width="4.5" stroke-linejoin="round"/>${shine}<text x="80" y="93" text-anchor="middle" font-family="${FONT}" font-size="42" font-weight="900" fill="#fff">在吗?</text><circle cx="52" cy="58" r="4" fill="#fff" opacity=".65"/><circle cx="68" cy="58" r="4" fill="#fff" opacity=".65"/><circle cx="84" cy="58" r="4" fill="#fff" opacity=".65"/></g>`);
    case '666':
      return svg(defs, `<g transform="rotate(-5 80 80)"><path d="M80 13 L96 30 L120 22 L128 46 L150 60 L137 83 L144 108 L120 119 L108 143 L82 134 L58 149 L42 128 L17 119 L23 93 L8 69 L29 51 L39 27 L63 32Z" fill="url(#bg5)" stroke="#433091" stroke-width="4.5" stroke-linejoin="round"/><text x="80" y="102" text-anchor="middle" font-family="${FONT}" font-size="55" font-weight="900" fill="#fff4a5" stroke="#433091" stroke-width="2.6" paint-order="stroke">666</text><path d="M31 35 l5 -11 l5 11 l11 5 l-11 5 l-5 11 l-5 -11 l-11 -5Z" fill="#fff"/></g>`);
    case 'bye':
      return svg(defs, `<g transform="rotate(4 80 80)"><rect x="13" y="42" width="134" height="82" rx="26" fill="url(#bg6)" stroke="#45627a" stroke-width="4.5"/><rect x="21" y="50" width="118" height="66" rx="20" fill="none" stroke="#fff" stroke-opacity=".28" stroke-width="2" stroke-dasharray="5 5"/>${shine}<text x="68" y="96" text-anchor="middle" font-family="${FONT}" font-size="37" font-weight="900" fill="#fff">告辞</text><path d="M106 91 q12 -15 25 0 M113 91 v15 M124 91 v18 M118 90 q8 7 14 -1" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><path d="M132 48 q7 -6 12 -1 M137 39 q5 -4 9 -1" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".7"/></g>`);
    default:
      return svg(defs, txt('表情'));
  }
}

function objectSticker(kind) {
  const defs = `
<linearGradient id="cup" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffd6b0"/><stop offset="1" stop-color="#ef9a62"/></linearGradient>
<linearGradient id="milktea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f7d6a4"/><stop offset="1" stop-color="#d89b62"/></linearGradient>
<linearGradient id="coff" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff1c9"/><stop offset="1" stop-color="#ffc36b"/></linearGradient>
<linearGradient id="giftbox" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ff8a9c"/><stop offset="1" stop-color="#ec436a"/></linearGradient>
<linearGradient id="starg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff8a9"/><stop offset="1" stop-color="#ffc23d"/></linearGradient>`;
  let art = '';
  switch (kind) {
    case 'milktea':
      art = `<g transform="translate(0 -15)">
<path d="M95 17 L83 68" stroke="#ff7c98" stroke-width="9" stroke-linecap="round"/><path d="M95 17 L83 68" stroke="#ffd5df" stroke-width="3" stroke-linecap="round" opacity=".85"/>
<path d="M43 57 Q80 50 117 57 L106 131 Q83 145 55 131Z" fill="url(#milktea)" stroke="#7a4a22" stroke-width="4.5" stroke-linejoin="round"/>
<path d="M50 76 Q80 70 110 76" fill="none" stroke="#f7e4c2" stroke-width="4" opacity=".65"/>
<rect x="36" y="46" width="88" height="15" rx="7.5" fill="#fff2dc" stroke="#7a4a22" stroke-width="4"/>
<circle cx="63" cy="121" r="6.5" fill="#59341f"/><circle cx="80" cy="129" r="6.5" fill="#59341f"/><circle cx="97" cy="119" r="6.5" fill="#59341f"/><circle cx="77" cy="110" r="5.5" fill="#6b4027"/>
<g transform="translate(80 91)"><circle cx="-17" cy="0" r="4.2" fill="#4a2b12"/><circle cx="17" cy="0" r="4.2" fill="#4a2b12"/><path d="M-9 11 Q0 20 9 11" fill="none" stroke="#4a2b12" stroke-width="3.8" stroke-linecap="round"/></g>
</g>${caption('奶茶续命', '#7a4a22')}`;
      break;
    case 'coffee':
      art = `<g transform="translate(0 -13)">
<path d="M61 35 Q53 46 61 55 M81 30 Q73 42 81 51 M100 35 Q92 46 100 55" fill="none" stroke="#b88a64" stroke-width="4.5" stroke-linecap="round" opacity=".78"/>
<circle cx="114" cy="98" r="23" fill="none" stroke="#7a4a22" stroke-width="12"/><circle cx="114" cy="98" r="22" fill="none" stroke="#ffe7ba" stroke-width="5"/>
<path d="M39 65 Q79 58 110 65 L105 127 Q83 142 52 127Z" fill="url(#coff)" stroke="#7a4a22" stroke-width="4.5" stroke-linejoin="round"/>
<ellipse cx="74.5" cy="66" rx="35.5" ry="9" fill="#8d5a3b" stroke="#7a4a22" stroke-width="3.5"/><path d="M57 65 Q72 60 88 66" fill="none" stroke="#d6a777" stroke-width="3" stroke-linecap="round"/>
<g transform="translate(76 99)"><circle cx="-16" cy="0" r="4" fill="#4a2b12"/><circle cx="16" cy="0" r="4" fill="#4a2b12"/><path d="M-8 12 Q0 19 8 12" fill="none" stroke="#4a2b12" stroke-width="3.6" stroke-linecap="round"/></g>
</g>${caption('来杯咖啡', '#7a4a22')}`;
      break;
    case 'flower':
      art = `<g transform="translate(0 -12)">
<path d="M80 143 Q85 105 80 72" fill="none" stroke="#2b9b59" stroke-width="6" stroke-linecap="round"/>
<path d="M82 107 Q57 93 49 73 Q73 76 82 107Z" fill="#74da88" stroke="#237b45" stroke-width="3.5" stroke-linejoin="round"/>
<path d="M84 119 Q106 104 115 88 Q91 91 84 119Z" fill="#74da88" stroke="#237b45" stroke-width="3.5" stroke-linejoin="round"/>
<g transform="translate(80 62)">
<circle cx="0" cy="-28" r="19" fill="#ff8aa5" stroke="#b53557" stroke-width="3.5"/><circle cx="-27" cy="-9" r="19" fill="#ff9eb7" stroke="#b53557" stroke-width="3.5"/><circle cx="27" cy="-9" r="19" fill="#ff9eb7" stroke="#b53557" stroke-width="3.5"/><circle cx="-16" cy="22" r="19" fill="#ff7f9f" stroke="#b53557" stroke-width="3.5"/><circle cx="16" cy="22" r="19" fill="#ff7f9f" stroke="#b53557" stroke-width="3.5"/>
<circle cx="0" cy="0" r="19" fill="#ffe37b" stroke="#b77c20" stroke-width="3.5"/><circle cx="-5" cy="-5" r="3" fill="#4a2b12"/><circle cx="5" cy="-5" r="3" fill="#4a2b12"/><path d="M-5 4 Q0 9 5 4" fill="none" stroke="#4a2b12" stroke-width="2.6" stroke-linecap="round"/>
</g><path d="M120 35 l4 -10 l4 10 l10 4 l-10 4 l-4 10 l-4 -10 l-10 -4Z" fill="#ffd85a"/></g>${caption('送你小花', '#b53557')}`;
      break;
    case 'gift':
      art = `<g transform="translate(0 -13)">
<rect x="37" y="69" width="86" height="66" rx="8" fill="url(#giftbox)" stroke="#952548" stroke-width="4.5"/>
<rect x="29" y="52" width="102" height="23" rx="7" fill="#ff718d" stroke="#952548" stroke-width="4.5"/>
<rect x="73" y="52" width="14" height="83" fill="#ffe285" stroke="#a76d1e" stroke-width="2.5"/>
<path d="M80 52 C57 50 41 24 60 22 C78 20 81 43 80 52Z" fill="#ffe285" stroke="#a76d1e" stroke-width="4" stroke-linejoin="round"/><path d="M80 52 C103 50 119 24 100 22 C82 20 79 43 80 52Z" fill="#ffe285" stroke="#a76d1e" stroke-width="4" stroke-linejoin="round"/>
<circle cx="80" cy="53" r="8" fill="#ffc747" stroke="#a76d1e" stroke-width="3"/>
<path d="M121 44 l4 -10 l4 10 l10 4 l-10 4 l-4 10 l-4 -10 l-10 -4Z" fill="#fff3a6"/><path d="M34 93 l2 -6 l2 6 l6 2 l-6 2 l-2 6 l-2 -6 l-6 -2Z" fill="#fff3a6"/>
</g>${caption('惊喜来袭', '#952548')}`;
      break;
    case 'star':
      art = `<g transform="translate(0 -15) rotate(-5 80 80)">
<path d="M80 16 L99 54 L141 60 L111 89 L118 132 L80 112 L42 132 L49 89 L19 60 L61 54Z" fill="url(#starg)" stroke="#8e5b12" stroke-width="4.8" stroke-linejoin="round"/>
<ellipse cx="62" cy="58" rx="11" ry="5" fill="#fff" opacity=".55" transform="rotate(-24 62 58)"/>
<g transform="translate(80 83)"><circle cx="-17" cy="-5" r="4.6" fill="#4a2b12"/><circle cx="17" cy="-5" r="4.6" fill="#4a2b12"/><circle cx="-18.5" cy="-6.5" r="1.5" fill="#fff"/><circle cx="15.5" cy="-6.5" r="1.5" fill="#fff"/><path d="M-10 10 Q0 21 10 10" fill="none" stroke="#5b2d12" stroke-width="4" stroke-linecap="round"/><circle cx="-28" cy="8" r="6" fill="#ff9898" opacity=".6"/><circle cx="28" cy="8" r="6" fill="#ff9898" opacity=".6"/></g>
<path d="M26 29 l4 -10 l4 10 l10 4 l-10 4 l-4 10 l-4 -10 l-10 -4Z" fill="#ff9f5d"/><circle cx="131" cy="29" r="5" fill="#7fd5ff"/><circle cx="137" cy="121" r="4" fill="#ff9fc0"/>
</g>${caption('闪亮登场', '#8e5b12')}`;
      break;
  }
  return svg(defs, art);
}

const files = {};
const items = [];
const add = (categoryId, id, name, keywords, svgText) => {
  const file = `${categoryId}/${id}.svg`;
  files[file] = svgText;
  items.push({ id, name, categoryId, keywords, file });
};

for (const [id, name, keywords] of [
  ['smile', '微笑', ['开心', '你好', '微笑']],
  ['grin', '大笑', ['哈哈', '开心', '大笑']],
  ['love', '爱心眼', ['喜欢', '爱了', '心动']],
  ['wow', '惊讶', ['天呐', '震惊', '哇']],
  ['sad', '委屈', ['难过', '求安慰', '委屈']],
  ['cry', '泪奔', ['哭了', '呜呜', '泪奔']],
  ['angry', '生气', ['气气', '哼', '生气']],
  ['sleepy', '困困', ['好困', '睡觉', '累了']],
]) add('faces', id, name, keywords, face(id));

for (const [id, name, text, keywords] of [
  ['hello', '你好呀', '你好', ['打招呼', '嗨', '你好']],
  ['ok', '收到', '收到', ['好的', '没问题', '收到']],
  ['thanks', '谢谢', '谢谢', ['感谢', '爱你', '谢谢']],
  ['cheer', '加油', '加油', ['冲', '打气', '努力']],
  ['offwork', '下班啦', '下班啦', ['下班', '溜了', '周末']],
  ['fish', '摸鱼中', '摸鱼中', ['摸鱼', '划水', '上班']],
  ['night', '晚安', '晚安', ['睡觉', '好梦', '晚安']],
  ['speechless', '无语', '无语', ['无语', '服了', '沉默']],
]) add('lemon', id, name, keywords, mascotSticker(id, text));

for (const [id, name, keywords] of [
  ['ok', '好滴', ['好的', '可以', '没问题']],
  ['received', '收到啦', ['收到', '明白', '好']],
  ['thanks', '谢谢啦', ['谢谢', '感谢', '爱心']],
  ['online', '在吗', ['在吗', '在不在', '呼叫']],
  ['666', '666', ['棒', '厉害', '666']],
  ['bye', '告辞', ['再见', '溜了', '告辞']],
]) add('reactions', id, name, keywords, badge(id));

for (const [id, name, keywords] of [
  ['milktea', '奶茶续命', ['奶茶', '快乐', '喝']],
  ['coffee', '来杯咖啡', ['咖啡', '上班', '提神']],
  ['flower', '送你小花', ['花', '感谢', '喜欢']],
  ['gift', '惊喜来袭', ['礼物', '惊喜', '生日']],
  ['star', '闪亮登场', ['星星', '厉害', '棒']],
]) add('objects', id, name, keywords, objectSticker(id));

const manifest = {
  id: 'lemon-original',
  name: '小柠檬原创表情',
  version: '1.0.0',
  author: '微聊工坊',
  license: 'MIT (original artwork created for this project)',
  description: '为微聊工坊手绘的原创表情包，不包含任何第三方或微信专有素材。',
  categories: [
    { id: 'faces', name: '笑脸', icon: 'smile' },
    { id: 'lemon', name: '小柠檬', icon: 'lemon' },
    { id: 'reactions', name: '回应', icon: 'heart' },
    { id: 'objects', name: '日常', icon: 'star' },
  ],
  items,
};

rmSync(packDir, { recursive: true, force: true });
for (const [file, content] of Object.entries(files)) {
  const full = join(packDir, file);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, content, 'utf8');
}
writeFileSync(join(packDir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');
console.log(`Generated ${items.length} original emoji files in ${packDir}`);
