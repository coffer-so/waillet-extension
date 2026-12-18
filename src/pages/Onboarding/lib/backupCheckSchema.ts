import { z } from 'zod'

export const createBackupCheckSchema = (expected: string[]) =>
  z.object({
    answers: z
      .array(z.string().trim().toLowerCase())
      .length(expected.length)
      .refine((answers) =>
        answers.every((answer, index) => answer === expected[index])
      ),
  })
