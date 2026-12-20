const { newId } = require('./util');

// Sample inventory used on first run so the demo is immediately usable.
// The admin panel can add, edit, or remove products at any time.
function defaultProducts() {
  return [
    { id: newId('prd'), name: 'Audífonos inalámbricos', description: 'Bluetooth, cancelación de ruido', price: 45, stock: 12 },
    { id: newId('prd'), name: 'Cable USB-C trenzado', description: '1 m, carga rápida', price: 8, stock: 40 },
    { id: newId('prd'), name: 'Batería externa 10.000 mAh', description: 'Dos puertos USB, carga rápida', price: 22, stock: 7 },
    { id: newId('prd'), name: 'Funda de silicona', description: 'Compatible con la mayoría de modelos', price: 12, stock: 15 },
    { id: newId('prd'), name: 'Cargador de pared 20 W', description: 'USB-C, carga rápida', price: 15, stock: 9 },
  ];
}

module.exports = { defaultProducts };
