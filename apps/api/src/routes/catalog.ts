import { Router } from 'express';
import { getDb } from '../db/database.js';
import { getIntegrationStatuses } from '../lib/integrations.js';

export const catalogRouter = Router();

catalogRouter.get('/locations/divisions', (_req, res) => {
  res.json(getDb().prepare('SELECT * FROM divisions ORDER BY name_en').all());
});

catalogRouter.get('/locations/districts', (req, res) => {
  const divId = req.query.divisionId ? Number(req.query.divisionId) : null;
  const rows = divId
    ? getDb().prepare('SELECT * FROM districts WHERE division_id = ? ORDER BY name_en').all(divId)
    : getDb().prepare('SELECT * FROM districts ORDER BY name_en').all();
  res.json(rows);
});

catalogRouter.get('/locations/upazilas', (req, res) => {
  const distId = req.query.districtId ? Number(req.query.districtId) : null;
  const rows = distId
    ? getDb().prepare('SELECT * FROM upazilas WHERE district_id = ? ORDER BY name_en').all(distId)
    : getDb().prepare('SELECT * FROM upazilas ORDER BY name_en').all();
  res.json(rows);
});

catalogRouter.get('/catalog/specialties', (_req, res) => {
  res.json(getDb().prepare('SELECT * FROM specialties ORDER BY name_en').all());
});

catalogRouter.get('/catalog/diseases', (_req, res) => {
  const rows = getDb()
    .prepare(
      `SELECT d.id, d.slug, d.name_en, d.name_bn,
              s.id as specialty_id, s.slug as specialty_slug, s.name_en as specialty_en, s.name_bn as specialty_bn
       FROM diseases d
       JOIN disease_specialties ds ON ds.disease_id = d.id
       JOIN specialties s ON s.id = ds.specialty_id
       ORDER BY d.name_en`
    )
    .all();
  res.json({
    disclaimerEn: 'Informational mapping only — not a medical diagnosis. Consult a registered physician.',
    disclaimerBn: 'এটি কেবল তথ্যগত নির্দেশিকা — কোনো চিকিৎসা রোগ নির্ণয় নয়। নিবন্ধিত চিকিৎসকের পরামর্শ নিন।',
    items: rows,
  });
});

catalogRouter.get('/catalog/packages', (_req, res) => {
  res.json(getDb().prepare('SELECT * FROM treatment_packages ORDER BY category, name_en').all());
});

catalogRouter.get('/catalog/product-categories', (req, res) => {
  const type = typeof req.query.type === 'string' ? req.query.type.toUpperCase() : null;
  const rows = type
    ? getDb().prepare('SELECT * FROM product_categories WHERE product_type = ? ORDER BY id').all(type)
    : getDb().prepare('SELECT * FROM product_categories ORDER BY product_type, id').all();
  res.json(rows);
});

catalogRouter.get('/faqs', (_req, res) => {
  res.json(getDb().prepare('SELECT * FROM faqs ORDER BY id').all());
});

catalogRouter.get('/integrations/status', (_req, res) => {
  res.json(getIntegrationStatuses());
});
