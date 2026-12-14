-- An attempt can be locked until a person has decided about it.
ALTER TYPE "AttemptStatus" ADD VALUE 'LOCKED';
ALTER TABLE "Attempt" ADD COLUMN "lockedAt" TIMESTAMP(3);
