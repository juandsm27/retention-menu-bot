const { newId } = require('./util');

// Sample inventory used on first run so the demo is immediately usable.
// The admin panel can add, edit, or remove products at any time.
function defaultProducts() {
  return [
    { id: newId('prd'), name: 'Café en grano', description: 'Tostado medio · bolsa de 1 kg', price: 18, stock: 24 },
    { id: newId('prd'), name: 'Harina de trigo', description: 'Bolsa de 5 kg', price: 9, stock: 18 },
    { id: newId('prd'), name: 'Aceite de oliva', description: 'Botella de 1 litro', price: 14, stock: 12 },
    { id: newId('prd'), name: 'Tomates frescos', description: 'Caja de 5 kg', price: 11, stock: 8 },
    { id: newId('prd'), name: 'Queso mozzarella', description: 'Bloque de 2 kg', price: 20, stock: 10 },
  ];
}

module.exports = { defaultProducts };
