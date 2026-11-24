import { findPhase } from '../catalog/definitions';
import type { Observation, Requirement, Sentiment } from '../generated/prisma/client';

/**
 * Payload of `requirement:new` and an item of the state's `requirements` list
 * (spec 005/R11). Only released requirements are shown.
 */
export interface RequirementView {
  id: string;
  text: string;
  /** The phase in which it was released. */
  phaseId: string;
  releasedAt: string;
}

/** Payload of `observation:new` and an item of the state's `observations` list (spec 005/R12). */
export interface ObservationView {
  id: string;
  phaseId: string;
  /** Criterion key of the phase definition. */
  criterion: string;
  /** Polish name of the criterion, for the panel. */
  criterionName: string;
  sentiment: Sentiment;
  text: string;
  createdAt: string;
}

/** Undefined for a requirement that is not released yet. */
export function toRequirementView(requirement: Requirement): RequirementView | undefined {
  if (!requirement.sessionPhaseId || !requirement.releasedAt) return undefined;
  return {
    id: requirement.id,
    text: requirement.text,
    phaseId: requirement.sessionPhaseId,
    releasedAt: requirement.releasedAt.toISOString(),
  };
}

/** `phaseKey` is the key of the observation's phase, to find the criterion name. */
export function toObservationView(observation: Observation, phaseKey: string): ObservationView {
  const criterion = findPhase(phaseKey)?.criteria.find((candidate) => candidate.key === observation.criterionKey);
  return {
    id: observation.id,
    phaseId: observation.sessionPhaseId,
    criterion: observation.criterionKey,
    criterionName: criterion?.name ?? observation.criterionKey,
    sentiment: observation.sentiment,
    text: observation.text,
    createdAt: observation.createdAt.toISOString(),
  };
}
