import { isNullableDate, isOneOf, isRecord } from "../../shared/lib/validate.ts";

const trialStates = ["eligible", "active", "expired", "unavailable"] as const;
const paidStates = ["none", "scheduled", "active", "expired", "withdrawn"] as const;
const plans = ["lower", "higher"] as const;
type TrialState = typeof trialStates[number];
type PaidState = typeof paidStates[number];
type Plan = typeof plans[number];
export const planNames: Record<Plan, string> = { lower: "Starter plan", higher: "Pro plan" };
export type Lifecycle = {
  trial: { state: TrialState; startsAt: string | null; expiresAt: string | null };
  paid: { state: PaidState; plan: Plan | null; startsAt: string | null; expiresAt: string | null; cancelAtPeriodEnd: boolean; nextPlan: Plan | null };
  nextChangeAt: string | null;
};
export function readLifecycle(value: unknown): Lifecycle {
  if (!isRecord(value) || !isRecord(value.trial) || !isRecord(value.paid) ||
      !isOneOf(value.trial.state, trialStates) ||
      !isOneOf(value.paid.state, paidStates) ||
      !(value.paid.plan === null || isOneOf(value.paid.plan, plans)) ||
      !(value.paid.nextPlan === null || isOneOf(value.paid.nextPlan, plans)) || typeof value.paid.cancelAtPeriodEnd !== "boolean" ||
      !isNullableDate(value.nextChangeAt)) throw new Error("Unexpected account lifecycle.");
  for (const period of [value.trial, value.paid]) {
    if (!isNullableDate(period.startsAt) || !isNullableDate(period.expiresAt) ||
        ((period.startsAt === null) !== (period.expiresAt === null)) ||
        (period.startsAt !== null && period.expiresAt !== null && Date.parse(period.startsAt) >= Date.parse(period.expiresAt))) throw new Error("Unexpected lifecycle dates.");
  }
  return value as Lifecycle;
}
