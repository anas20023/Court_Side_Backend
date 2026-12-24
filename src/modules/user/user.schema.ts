import { z } from 'zod';

export const applicationSchema = z.object({
  location: z.string().trim().min(1, 'Location is required').max(160),
  phoneNumber: z.string().trim().min(5, 'Enter a valid phone number').max(30),
  email: z.string().email().max(320),
  descriptionMarkdown: z.string().trim().min(1, 'Description is required').max(10000),
});

export const applicationStatusSchema = z.enum(['PENDING', 'APPROVED', 'REJECTED']);

export const decisionSchema = z.object({
  status: applicationStatusSchema.exclude(['PENDING']),
  rejectionReason: z.string().trim().max(1000).optional(),
});

export type ApplicationInput = z.infer<typeof applicationSchema>;
export type ApplicationStatus = z.infer<typeof applicationStatusSchema>;
export type Decision = z.infer<typeof decisionSchema>;
