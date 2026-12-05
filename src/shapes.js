// The big shapes the props are stacked into. A shape lists its cells on the
// voxel grid, each with the zone it belongs to, and says which kinds of prop
// fill each zone. The generator turns the zones into props.
//
// A zone is a list of rings, from the outside in: [{ kinds, thick?, dots?,
// patch? }, ...]. A ring is `thick` props deep (1 when left out) and the last
// one takes whatever is left inside. `kinds` is { kind: weight }; the kinds of
// a ring lie in patches of about `patch` cells. `dots` is { kind: share }: that
// share of the props on the outside of the first ring is swapped for the kind.
//
// The pattern used below: a ring two props thick of one kind, dotted with its
// look-alike of the same colour, and the look-alike again in bulk inside. A
// crate of the look-alike finds its few props on the outside and then has to
// wait until the ring is dug through, so sending it early costs a slot.

// Adds the cells of layer y that lie within `reach` of the middle of the grid.
// reach2 is the squared distance in cells; `square` cuts a square instead.
function layer(cells, size, y, reach2, zone, square = false) {
  const mid = (size - 1) / 2;
  for (let z = 0; z < size; z++) {
    for (let x = 0; x < size; x++) {
      const dx = x - mid;
      const dz = z - mid;
      const inside = square ? Math.max(Math.abs(dx), Math.abs(dz)) ** 2 <= reach2 && dx * dx + dz * dz < 2 * reach2 : dx * dx + dz * dz <= reach2;
      if (inside) cells.push({ x, y, z, zone });
    }
  }
}

function stack(size, layers) {
  const cells = [];
  layers.forEach(([reach2, zone, square], y) => layer(cells, size, y, reach2, zone, square));
  return cells;
}

export const SHAPES = {
  // A cupcake: a cookie wrapper, pink frosting and a strawberry on top.
  cupcake: {
    title: 'Cupcake',
    w: 7,
    h: 8,
    d: 7,
    cells: () =>
      stack(7, [
        [5, 'wrap'],
        [5, 'wrap'],
        [8, 'wrap'],
        [10, 'frost'],
        [10, 'frost'],
        [5, 'frost'],
        [2, 'frost'],
        [0, 'cherry'],
      ]),
    zones: {
      wrap: [{ kinds: { cookie: 1 } }, { kinds: { banana: 1 } }],
      frost: [{ kinds: { donutPink: 1 }, dots: { strawberry: 0.15 } }, { kinds: { banana: 1 } }],
      cherry: [{ kinds: { strawberry: 1 } }],
    },
  },

  // A burger: bun, patty, a square slice of cheese, lettuce and the bun on top.
  burger: {
    title: 'Burger',
    w: 9,
    h: 7,
    d: 9,
    cells: () =>
      stack(9, [
        [13, 'bun'],
        [17, 'patty'],
        [16, 'cheese', true],
        [20, 'lettuce'],
        [17, 'bun'],
        [13, 'bun'],
        [5, 'bun'],
      ]),
    zones: {
      bun: [{ kinds: { croissant: 1 }, thick: 2, dots: { donut: 0.12 } }, { kinds: { donut: 1 } }],
      patty: [{ kinds: { sausage: 1 }, thick: 2, dots: { cookie: 0.12 } }, { kinds: { cookie: 1 } }],
      cheese: [{ kinds: { cheese: 1 }, thick: 2, dots: { banana: 0.12 } }, { kinds: { banana: 1 } }],
      lettuce: [{ kinds: { broccoli: 1 }, thick: 2, dots: { apple: 0.12 } }, { kinds: { apple: 1 } }],
    },
  },

  // A three-tier cake with a strawberry topper.
  cake: {
    title: 'Party Cake',
    w: 11,
    h: 10,
    d: 11,
    cells: () =>
      stack(11, [
        [26, 'base'],
        [26, 'base'],
        [26, 'custard'],
        [13, 'pink'],
        [13, 'pink'],
        [13, 'blue'],
        [5, 'top'],
        [5, 'top'],
        [1, 'cherry'],
        [0, 'cherry'],
      ]),
    zones: {
      base: [{ kinds: { cookie: 1 }, thick: 2, dots: { sausage: 0.12 } }, { kinds: { sausage: 1 } }, { kinds: { croissant: 1, donut: 1 } }],
      custard: [{ kinds: { banana: 1 }, thick: 2, dots: { cheese: 0.12 } }, { kinds: { cheese: 1 } }, { kinds: { croissant: 1, donut: 1 } }],
      pink: [{ kinds: { donutPink: 1 }, thick: 2, dots: { strawberry: 0.12 } }, { kinds: { strawberry: 1 } }],
      blue: [{ kinds: { donutBlue: 1 }, thick: 2, dots: { cup: 0.15 } }, { kinds: { cup: 1 } }],
      top: [{ kinds: { donutPink: 1 }, dots: { strawberry: 0.12 } }, { kinds: { strawberry: 1 } }],
      cherry: [{ kinds: { strawberry: 1 } }],
    },
  },
};
