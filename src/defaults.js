const { newId } = require('./util');

const LINE_CATALOG = [
  { number: 1000, name: 'Serie Belzona 1000', description: 'Masillas y revestimientos epoxi' },
  { number: 2000, name: 'Serie Belzona 2000', description: 'Elastómeros' },
  { number: 3000, name: 'Serie Belzona 3000', description: 'Membranas' },
  { number: 4000, name: 'Serie Belzona 4000', description: 'Cementicios' },
  { number: 5000, name: 'Serie Belzona 5000', description: 'Recubrimientos' },
  { number: 6000, name: 'Serie Belzona 6000', description: 'Epoxi rico en zinc' },
  { number: 7000, name: 'Serie Belzona 7000', description: 'Nivelaciones' },
  { number: 8000, name: 'Serie Belzona 8000', description: 'Sistemas lubricantes' },
  { number: 9000, name: 'Serie Belzona 9000', description: 'Accesorios' },
  { number: 10000, name: 'Morteros cementicios', description: 'Morteros de reparación', image: '/static/images/lines/4000.svg' },
];

const PRODUCT_DEFINITIONS = [
  [1000, '1111', '1 kilo', 'MO-BEL-1111-1KG'],
  [1000, '1111', '2 kilos', 'MO-BEL-1111-2KG'],
  [1000, '1121', '1 kilo', 'MO-BEL-1121-1KG'],
  [1000, '1121', '3 kilos', 'MO-BEL-1121-3KG'],
  [1000, '1161', '5 kilos', 'MO-BEL-1161-5KG'],
  [1000, '1212', '450 gramos', 'MO-BEL-1212-450G'],
  [1000, '1221', '125 gramos', 'MO-BEL-1221-125G'],
  [1000, '1251', '1 kilo', 'MO-BEL-1251-1KG'],
  [1000, '1511', '1 kilo', 'MO-BEL-1511-1KG'],
  [1000, '1511', '2 kilos', 'MO-BEL-1511-2KG'],
  [1000, '1391T', '3 kilos', 'MO-BEL-1391T-3KG'],
  [1000, '1391T', '1 kilo', 'MO-BEL-1391T-1KG'],
  [1000, '1311', '2 kilos', 'MO-BEL-1311-2KG'],
  [1000, '1321', '1 kilo', 'MO-BEL-1321-1KG'],
  [1000, '1381', '2.5 litros · blanco', 'MO-BEL-1381-2-5L-BLANCO'],
  [1000, '1812', '5 kilos × 4', 'MO-BEL-1812-5KG-X4'],
  [1000, '1984', '2.5 litros', 'MO-BEL-1984-2-5L'],
  [1000, '1983', '3 litros', 'MO-BEL-1983-3L'],
  [2000, '2111', '500 gramos', 'MO-BEL-2111-500G'],
  [2000, '2311', '75 gramos', 'MO-BEL-2311-75G'],
  [3000, '3911', '5 litros', 'MO-BEL-3911-5L'],
  [2000, '2921/2911', '125 gramos', 'MO-BEL-2921-2911-125G'],
  [3000, '3211', '22 kilos', 'MO-BEL-3211-22KG'],
  [3000, '3412', '515 gramos', 'MO-BEL-3412-515G'],
  [4000, '4181', '25 litros', 'MO-BEL-4181-25L'],
  [4000, '4154', '3.25 litros', 'MO-BEL-4154-3-25L'],
  [4000, '4311', '1.5 kilos', 'MO-BEL-4311-1-5KG'],
  [4000, '4341', '1.5 kilos', 'MO-BEL-4341-1-5KG'],
  [4000, '4521', '4 kilos', 'MO-BEL-4521-4KG'],
  [4000, '4911', '3 kilos', 'MO-BEL-4911-3KG'],
  [5000, '5111', '3.5 litros · blanco', 'MO-BEL-5111-3-5L-BLANCO'],
  [5000, '5122', '1 litro', 'MO-BEL-5122-1L'],
  [5000, '5233', '3.2 litros · transparente', 'MO-BEL-5233-3-2L-TRANS'],
  [5000, '5115', '0.75 litros', 'MO-BEL-5115-0-75L'],
  [5000, '5811', '4 litros · negro', 'MO-BEL-5811-4L-NEGRO'],
  [5000, '5811', '4 litros · gris', 'MO-BEL-5811-4L-GRIS'],
  [5000, '5811', '15 litros', 'MO-BEL-5811-15L'],
  [5000, '5815', '4 litros', 'MO-BEL-5815-4L'],
  [5000, '5815', '15 litros', 'MO-BEL-5815-15L'],
  [5000, '5831', '16 litros', 'MO-BEL-5831-16L'],
  [5000, '5831', '2 litros · gris', 'MO-BEL-5831-2L-GRIS'],
  [5000, '5831', '4 litros · gris', 'MO-BEL-5831-4L-GRIS'],
  [5000, '5812DW', '13.5 litros · azul', 'MO-BEL-5812DW-13-5L-AZUL'],
  [5000, '5821', '4 litros · gris', 'MO-BEL-5821-4L-GRIS'],
  [5000, '5851', '1.5 kilos', 'MO-BEL-5851-1-5KG'],
  [5000, '5851', '8 kilos', 'MO-BEL-5851-8KG'],
  [5000, '5892', '15 litros · gris', 'MO-BEL-5892-15L-GRIS'],
  [7000, '7311', '0.8 litros', 'MO-BEL-7311-0-8L'],
  [8000, '8211', '500 gramos', 'MO-BEL-8211-500G'],
  [8000, '8411', '500 litros', 'MO-BEL-8411-500L'],
  [9000, '9111', '1 pinta', 'MO-BEL-9111-1PINTA'],
  [9000, '9111', '1 galón', 'MO-BEL-9111-1GALON'],
  [9000, '9341', 'rollo de 4 metros × 25 cm', 'MO-BEL-9341-4M-X25CM'],
  [9000, '9341', 'rollo de 10 metros × 22.5 cm', 'MO-BEL-9341-10M-X22-5CM'],
  [9000, '9371', 'rollo de 64 metros × 25.4 cm', 'MO-BEL-9371-64M-X25-4CM'],
  [9000, '9381', 'rollo de 64 metros × 25.4 cm', 'MO-BEL-9381-64M-X25-4CM'],
  [9000, '9381', 'rollo de 64 metros × 8.4 cm', 'MO-BEL-9381-64M-X8-4CM'],
  [9000, '9382', 'rollo de 100 metros × 10 cm', 'MO-BEL-9382-100M-X10CM'],
  [9000, '9411', '100 gramos', 'MO-BEL-9411-100G'],
  [9000, '9611', 'barra de 54 cm³', 'MO-BEL-9611-BARRA-54CM3'],
  [9000, 'Tourniquete', 'Tourniquete', 'MO-BEL-TOURNIQUETE'],
  [9000, '9621', 'kit de 3D', 'MO-BEL-9621-KIT-3D'],
  [10000, 'Cement Rapid Fino', 'saco de 22 kilos', 'MO-CEMENT-RAPID-FINO-22KG'],
  [10000, 'Cement Rapid Grueso', 'saco de 22 kilos', 'MO-CEMENT-RAPID-GRUESO-22KG'],
];

function defaultProducts() {
  const linesByNumber = new Map(LINE_CATALOG.map(line => [line.number, line]));
  return PRODUCT_DEFINITIONS.map(([lineNumber, productCode, presentation, sku]) => {
    const line = linesByNumber.get(lineNumber);
    if (!line) throw new Error(`No existe la serie ${lineNumber} para el producto ${productCode}.`);
    const isBelzona = lineNumber !== 10000;
    const code = isBelzona ? `Belzona ${productCode}` : productCode;
    return {
      id: newId('prd'),
      sku,
      code,
      name: `${code} · ${presentation}`,
      description: line.description,
      line: lineNumber,
      lineName: line.name,
      image: line.image || `/static/images/lines/${line.number}.svg`,
      price: null,
      stock: 0,
      active: true,
    };
  });
}

module.exports = { LINE_CATALOG, defaultProducts };
