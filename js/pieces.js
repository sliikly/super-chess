// Малюнки фігур. Ключ = тип фігури в рушії, полотно 48x48.
// body заливається кольором сторони, line малюється поверх тонкою лінією.
const PIECES = {
  1: { title: 'пішак', body: 'M24 9a6.5 6.5 0 0 1 4 11.6h3v3.6h-3c.4 5 2 9 5 12.3H15c3-3.3 4.6-7.3 5-12.300h-3v-3.600h3A6.5 6.5 0 0 1 24 9z', line: '' },
  2: { title: 'кінь', body: 'M14.5 36.500c0-7.5 6.5-9.5 7-15.5-2.5 1.2-4.5 2.6-6.3 4.7-1.7 2-5.7.8-5.7-2.2 0-3.5 4-6 5.5-10.5.9-2.6 2.7-4.2 5-5l.6-4.5 4.7 4C34 8.8 38 17 38 25.500c0 4.5-1 8-2.5 11z', line: 'M27.5 11.500c5 2.5 7 8 6.8 15M12.8 22.800l.8-.8', eye: [20, 14.5] },
  3: { title: 'слон', body: 'M24 4a2.8 2.8 0 0 1 1.9 4.900C31 12 33.5 16 33.5 20.500c0 3.3-1.6 5.5-3.5 7h2v3.500h-2.500l2 5.500h-15l2-5.500H16v-3.500h2c-1.9-1.5-3.5-3.7-3.5-7C14.5 16 17 12 22.1 8.900A2.8 2.8 0 0 1 24 4z', line: 'M24 14.500v8M20 18.500h8' },
  4: { title: 'тура', body: 'M12.5 8h6v4h3V8h5v4h3V8h6v9.500L32 21l1.5 15.500h-19L16 21l-3.5-3.500z', line: 'M13.5 17.500h21M16 21.500h16' },
  5: { title: 'ферзь', body: 'M24 5a3 3 0 0 1 1.5 5.600L30 20l5.2-8a2.7 2.7 0 1 1 2.9.9L33.5 28H34v3h-2.500l1.5 5.500H15L16.5 31H14v-3h.5L9.9 12.900a2.7 2.7 0 1 1 2.9-.9L18 20l4.5-9.400A3 3 0 0 1 24 5z', line: 'M15 27.800h18' },
  6: { title: 'король', body: 'M22.3 3h3.400v3h3v3.300h-3v3.200c1.5 0 2.5.7 3.3 1.5 4.5-1.7 9.5.6 9.5 5.5 0 4-3.5 6-5 8.500h.5v3h-2.500l1.5 5.500H15l1.5-5.500H14v-3h.5c-1.5-2.5-5-4.5-5-8.5 0-4.9 5-7.2 9.5-5.5.8-.8 1.8-1.5 3.3-1.500V9.300h-3V6h3z', line: 'M24 14v13.500M15 27.800h18' },
};
const FOOT = 'M13 36.500h22c1.5 1.7 3 3.4 3 5.500v2H10v-2c0-2.1 1.5-3.8 3-5.500z';

document.getElementById('sprites').innerHTML = Object.entries(PIECES).map(([k, p]) => `
  <symbol id="p${k}" viewBox="0 0 48 48">
    <g fill="var(--f)"><path d="${p.body}"/><path d="${FOOT}"/></g>
    <g clip-path="url(#shade)" fill="var(--d)"><path d="${p.body}"/><path d="${FOOT}"/></g>
    <g fill="none" stroke="var(--s)" stroke-width="1.8" stroke-linejoin="round"><path d="${p.body}"/><path d="${FOOT}"/></g>
    <path d="${p.line}" fill="none" stroke="var(--l)" stroke-width="1.8" stroke-linecap="round"/>
    ${p.eye ? `<circle cx="${p.eye[0]}" cy="${p.eye[1]}" r="1.5" fill="var(--l)"/>` : ''}
  </symbol>`).join('');

const pieceSvg = p => `<svg class="piece ${p > 0 ? 'w' : 'b'}" viewBox="0 0 48 48" aria-hidden="true"><use href="#p${Math.abs(p)}"/></svg>`;
