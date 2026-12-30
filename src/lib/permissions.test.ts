import { describe, expect, it } from 'vitest';
import { canManageSpend, canManageTeam, canSimulate, canViewTeam, canWriteLeads } from './permissions';

describe('role permissions', () => {
  it('admin can do everything', () => {
    expect(canWriteLeads('admin')).toBe(true);
    expect(canManageSpend('admin')).toBe(true);
    expect(canManageTeam('admin')).toBe(true);
    expect(canViewTeam('admin')).toBe(true);
    expect(canSimulate('admin')).toBe(true);
  });

  it('manager can write leads/spend and view team but cannot invite', () => {
    expect(canWriteLeads('manager')).toBe(true);
    expect(canManageSpend('manager')).toBe(true);
    expect(canManageTeam('manager')).toBe(false);
    expect(canViewTeam('manager')).toBe(true);
    expect(canSimulate('manager')).toBe(true);
  });

  it('agent can write leads but not spend/team', () => {
    expect(canWriteLeads('agent')).toBe(true);
    expect(canManageSpend('agent')).toBe(false);
    expect(canManageTeam('agent')).toBe(false);
    expect(canViewTeam('agent')).toBe(false);
    expect(canSimulate('agent')).toBe(true);
  });

  it('viewer is read-only everywhere', () => {
    expect(canWriteLeads('viewer')).toBe(false);
    expect(canManageSpend('viewer')).toBe(false);
    expect(canManageTeam('viewer')).toBe(false);
    expect(canViewTeam('viewer')).toBe(false);
    expect(canSimulate('viewer')).toBe(false);
  });
});
