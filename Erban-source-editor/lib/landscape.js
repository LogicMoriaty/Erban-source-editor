// The same shoreline in both themes. Use a separate gradient namespace for each view.
(function () {
  'use strict';
  let instance = 0;
  window.erbanLandscape = function () {
    const id = 'eb-ridge-' + (++instance) + '-';
    const paint = name => 'url(#' + id + name + ')';
    const gradient = (name, stops, radial = false) => {
      const tag = radial ? 'radialGradient' : 'linearGradient';
      return '<' + tag + ' id="' + id + name + '"' + (radial ? '' : ' x2="0" y2="1"') + '>' +
        stops.map(([at,color,opacity = 1]) => '<stop offset="' + at + '" stop-color="var(--eb-' + color + ')" stop-opacity="' + opacity + '"/>').join('') +
        '</' + tag + '>';
    };
    let seed = 40;
    const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    let stars = '', ripples = '', firs = '';
    for (let i = 0; i < 64; i++) {
      stars += '<circle cx="' + Math.round(rnd()*180) + '" cy="' + Math.round(rnd()*167) +
        '" r="' + (.25+rnd()*.68).toFixed(2) + '" opacity="' + (.25+rnd()*.72).toFixed(2) + '"/>';
    }
    for (let i = 0; i < 68; i++) {
      const y = rnd()*84, x = 116 + (rnd()-.5)*(12+y*.69);
      ripples += '<path opacity="' + (.15+rnd()*.6).toFixed(2) + '" d="M' +
        Math.round(x) + ' ' + (209+y).toFixed(1) + 'h' + Math.round(1+rnd()*(4+y*.12)) + '"/>';
    }
    for (let i = 0; i < 62; i++) {
      const x = i < 41 ? rnd()*80 : 142+rnd()*40;
      const base = x < 90 ? 232+x*.48 : 240+(182-x)*.68;
      const h = Math.round((6+rnd()*30)*Math.abs(x-96)/96);
      firs += '<path transform="translate(' + Math.round(x) + ' ' + Math.round(base+4) +
        ') scale(' + (h/20).toFixed(2) + ')" d="m0-22-2.3 8 1-.5-2.6 6.5 1.8-.9L-5-3h4v4h2v-4h4L2-9l1.8 1L1-14.5l1.3.5Z"/>';
    }
    return [
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 340" preserveAspectRatio="xMidYMax slice" focusable="false"><defs>',
      gradient('sky',[[0,'rail'],[.30,'sky'],[.48,'mist'],[.62,'horizon']]),
      gradient('light',[[0,'orb',.68],[.35,'orb',.22],[1,'orb',0]],true),
      gradient('water',[[0,'horizon'],[.23,'mist'],[.72,'sky'],[1,'rail']]),
      gradient('ridge',[[0,'mountain'],[1,'mist']]),
      gradient('front',[[0,'shore'],[1,'rail']]),
      '</defs><path fill="' + paint('sky') + '" d="M0 0H180V340H0Z"/>',
      '<g class="eb-starlight" fill="#fff">' + stars,
      '<path d="m35 92 1 3 3 1-3 1-1 3-1-3-3-1 3-1Zm103-50 .7 2.5 2.3.5-2.3.7-.7 2.3-.7-2.3L135 45l2.3-.5Z"/>',
      '<path opacity=".75" d="m45 119 44-28-43 29zM128 77l22-14-21 15z"/></g>',
      '<circle cx="119" cy="128" r="66" fill="' + paint('light') + '"/>',
      '<circle cx="119" cy="128" r="21" fill="var(--eb-orb)" opacity=".16"/>',
      '<circle cx="119" cy="128" r="16.5" fill="var(--eb-orb)"/>',
      '<g fill="var(--eb-orb)" opacity=".38"><path d="m89 140 5-1.5 14-.6 15 1.4 19-.4 20 1.1Zm-79 9 24-1.8 20 .7 11 1.1Zm112-23 32-1.4 18 1.4Z"/></g>',
      '<path class="eb-birds" stroke="var(--eb-shore)" fill="none" d="M26 99q5-1 8 3 1-4 6-6m2 14q4-1 6 1 1-3 4-3m8-22q3 0 5 2 1-3 5-4"/>',
      '<path fill="' + paint('ridge') + '" opacity=".67" d="M0 167 12 160 19 162 36 147 47 156 51 155 62 165 77 169 94 157 100 158 108 164 116 165 136 179 161 161 180 159V209H0Z"/>',
      '<path fill="' + paint('ridge') + '" d="m0 153 18 10 8 1 16 13 8-1 9-3 15 8 16 4 13 5 13-7 9 2 17-10 5 1 14-13 10-6 9-1v56H0Z"/>',
      '<path fill="var(--eb-mountain)" d="M0 170q17 3 35 14l14 2q12 8 34 14l15 8H0Zm180 6-14 5-8 6-17 3-17 10-13 3-20 5h89Z"/>',
      '<path fill="' + paint('water') + '" d="M0 208h180v132H0Z"/>',
      '<g fill="none" stroke="var(--eb-orb)" stroke-linecap="round" stroke-width=".75">' + ripples,
      '<path opacity=".5" d="M50 212h42m-75 5h47m13 13h29m-35 6h18m56-17h30m-24 23h11"/></g>',
      '<path fill="var(--eb-shore)" opacity=".8" d="M0 186q17 6 35 19l31 9 15 5H0Zm180 7q-16 3-29 16l-16 4h45Z"/>',
      '<g fill="var(--eb-shore)"><path d="M80 237q5 1.5 15-.5l-2.3 2.6-10 .2Zm7-.6 1-14 6 12ZM86 226l-.8 9h-5Z"/>',
      firs + '</g><path fill="' + paint('front') + '" d="M0 227 22 242 38 246 66 261 89 271 110 277 128 268 147 261 161 247 180 235V340H0Z"/>',
      '</svg>'
    ].join('');
  };
})();
