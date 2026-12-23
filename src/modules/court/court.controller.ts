import type { RequestHandler } from 'express';
import { courtCreateSchema, courtUpdateSchema } from './court.schema.js';
import * as service from './court.service.js';
export const list: RequestHandler = async (req, res) => {
  const page = Math.max(Number(req.query.page) || 1, 1);
  const pageSize = Math.min(Math.max(Number(req.query.pageSize) || 10, 1), 50);
  res.json(
    await service.listCourts(req.query.q as string, req.query.area as string, page, pageSize),
  );
};
export const mine: RequestHandler = async (req, res) => {
  const page = Math.max(Number(req.query.page) || 1, 1);
  const pageSize = Math.min(Math.max(Number(req.query.pageSize) || 10, 1), 50);
  res.json(await service.listProviderCourts(req.user!.id, page, pageSize));
};
export const get: RequestHandler = async (req, res) =>
  res.json(await service.getCourt(String(req.params.id), req.query.date));
export const create: RequestHandler = async (req, res) =>
  res.status(201).json(await service.createCourt(req.user!.id, courtCreateSchema.parse(req.body)));
export const update: RequestHandler = async (req, res) =>
  res.json(
    await service.updateCourt(
      String(req.params.id),
      req.user!.id,
      courtUpdateSchema.parse(req.body),
      req.user!.role === 'admin',
    ),
  );
export const remove: RequestHandler = async (req, res) => {
  await service.deleteCourt(String(req.params.id), req.user!.id, req.user!.role === 'admin');
  res.status(204).send();
};
export const browse: RequestHandler = async (req, res) => {
  const { q, area, max, sort, page } = req.query;
  const limit = Number(max);
  res.json(
    await service.browseCourts(
      String(q ?? '').trim(),
      String(area ?? 'all'),
      Number.isSafeInteger(limit) && limit > 0 && limit <= 21474836 ? limit * 100 : undefined,
      String(sort),
      Math.max(1, Math.floor(Number(page) || 1)),
      req.query.date,
    ),
  );
};
