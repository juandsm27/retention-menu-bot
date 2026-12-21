const { newId } = require('./util');

const LINE_CATALOG = [
  { number: 1000, name: 'Masillas y revestimientos epoxi' },
  { number: 2000, name: 'Elastómeros' },
  { number: 3000, name: 'Membranas' },
  { number: 4000, name: 'Cementicios' },
  { number: 5000, name: 'Recubrimientos' },
  { number: 6000, name: 'Epoxi rico en zinc' },
  { number: 7000, name: 'Nivelaciones' },
  { number: 8000, name: 'Sistemas lubricantes' },
  { number: 9000, name: 'Accesorios' },
];

function defaultProducts() {
  return LINE_CATALOG.flatMap(line => {
    const prefix = String(line.number / 1000);
    const products = [
      { code: `${prefix}111`, sizes: [1, 2] },
      { code: `${prefix}121`, sizes: [1, 3] },
    ];

    return products.flatMap(product => product.sizes.map(size => ({
      id: newId('prd'),
      sku: `BEL-${product.code}-${size}KG`,
      code: `Belzona ${product.code}`,
      name: `Belzona ${product.code} · Kit de ${size} kg`,
      description: line.name,
      line: line.number,
      lineName: line.name,
      image: `/static/images/lines/${line.number}.svg`,
      price: null,
      stock: 0,
      active: true,
    })));
  });
}

module.exports = { LINE_CATALOG, defaultProducts };
