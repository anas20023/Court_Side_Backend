import type { RequestHandler } from 'express';
import { pageOptions } from '../../lib/pagination.js';
import { applicationSchema, applicationStatusSchema, decisionSchema } from './user.schema.js';
import * as service from './user.service.js';

export const submitApplication: RequestHandler = async (req, res) => {
  const data = applicationSchema.parse(req.body);
  const application = await service.submitApplication(req.user!.id, data);
  res.status(201).json(application);
};

export const getMyApplication: RequestHandler = async (req, res) => {
  res.json(await service.getApplication(req.user!.id));
};

export const listApplications: RequestHandler = async (req, res) => {
  const { page } = pageOptions(req.query);
  const { status } = req.query;
  const filter = typeof status === 'string' ? applicationStatusSchema.parse(status) : undefined;
  res.json(await service.listApplications(page, filter));
};

export const reviewApplication: RequestHandler = async (req, res) => {
  const decision = decisionSchema.parse(req.body);
  const application = await service.reviewApplication(
    String(req.params.id),
    decision,
    req.user!.email,
  );
  res.json(application);
};
