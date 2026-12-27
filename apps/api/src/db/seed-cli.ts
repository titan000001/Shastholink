import { seedIfEmpty } from './seed.js';

const seeded = seedIfEmpty();
console.log(seeded ? 'ShasthoLink [DEMO] database seeded successfully.' : 'Database already initialized — skipping seed.');
