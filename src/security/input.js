const { z } = require('zod');

const plainText = (max) => z.string()
  .trim()
  .min(1)
  .max(max)
  .refine((value) => !/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(value), {
    message: 'Control characters are not allowed'
  });

const emailSchema = z.string().trim().email().max(254);
const passwordSchema = z.string().min(12).max(128);

module.exports = { emailSchema, passwordSchema, plainText };
