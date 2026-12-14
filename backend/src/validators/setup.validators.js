import { z } from 'zod';
import { emailSchema, nameSchema, passwordSchema } from './common.js';

export const setupSchema = {
  body: z.strictObject({
    businessName: z.string('El nombre del negocio es obligatorio').trim().min(2, 'El nombre del negocio es muy corto').max(120),
    name: nameSchema,
    email: emailSchema,
    password: passwordSchema,
  }),
};
