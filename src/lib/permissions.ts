// Pure role-permission helpers — single source of truth, unit-tested.
import type { Role } from '../types';

export function canWriteLeads(role: Role): boolean {
  return role === 'admin' || role === 'manager' || role === 'agent';
}

export function canManageSpend(role: Role): boolean {
  return role === 'admin' || role === 'manager';
}

export function canManageTeam(role: Role): boolean {
  return role === 'admin';
}

export function canViewTeam(role: Role): boolean {
  return role === 'admin' || role === 'manager';
}

export function canSimulate(role: Role): boolean {
  return canWriteLeads(role);
}
