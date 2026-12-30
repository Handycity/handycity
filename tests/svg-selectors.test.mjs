import assert from 'node:assert/strict';
import { test } from 'node:test';
import { optimize } from 'svgo';

test('SVG optimization applies embedded CSS and attribute removal only to matching paths', () => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg">
    <style>
      g.mark > path.active[data-kind="icon"] { fill: red }
      #plain { stroke: navy }
      g.mark > path.hidden { display: none }
    </style>
    <g class="mark">
      <path class="active" data-kind="icon" data-private="remove" d="M1 1h2"/>
      <path id="plain" data-kind="icon" data-private="keep" d="M2 3h4"/>
      <path class="hidden" d="M5 5h1"/>
    </g>
  </svg>`;
  const { data } = optimize(svg, {
    plugins: [
      'removeHiddenElems',
      {
        name: 'removeAttributesBySelector',
        params: { selector: 'g.mark > path:not(#plain)[data-kind="icon"]', attributes: ['data-private'] }
      },
      'inlineStyles'
    ]
  });
  const paths = data.match(/<path\b[^>]*>/g);
  assert.equal(paths.length, 2);
  assert.match(paths[0], /style="fill:red"/);
  assert.doesNotMatch(paths[0], /data-private/);
  assert.match(paths[1], /style="stroke:navy"/);
  assert.match(paths[1], /data-private="keep"/);
});
