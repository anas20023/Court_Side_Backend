import type { RequestHandler } from 'express';
import * as service from './overview.service.js';

export const admin: RequestHandler = async (_req, res) => {
  res.json(await service.getAdminOverview());
};

export const provider: RequestHandler = async (req, res) => {
  res.json(await service.getProviderOverview(req.user!.id));
};

export const player: RequestHandler = async (_req, res) => {
  res.json(await service.getPlayerOverview());
};
