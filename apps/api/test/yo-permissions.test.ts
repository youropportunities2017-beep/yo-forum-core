import { describe, expect, it } from 'vitest';
import { permits, type Actor, type Space, type Grant, type Action } from '../src/yo-permissions';

const admin: Actor = {uid:1,gid:1,banned:false};
const member: Actor = {uid:2,gid:101,banned:false};
const moderator: Actor = {uid:3,gid:4,banned:false};
const space: Space = {id:10,kind:'channel',status:'published',visibility:'public'};
const grant: Grant = {uid:3,spaceId:10,canModerate:true,canPublish:true};
const writes: Action[] = ['createSpace','configureSpace','assignRole','publish','moderate'];

describe('YO Community alpha permissions', () => {
  it('allows only public published anonymous reads', () => {
    expect(permits('read',null,space)).toBe(true);
    expect(permits('read',null,{...space,visibility:'private'})).toBe(false);
    expect(permits('read',null,{...space,status:'draft'})).toBe(false);
    expect(permits('read',null,{...space,status:'archived'})).toBe(false);
  });
  it('denies all guest and member writes', () => {
    for (const action of writes) {
      expect(permits(action,null,space,grant)).toBe(false);
      expect(permits(action,member,space,{...grant,uid:member.uid})).toBe(false);
    }
  });
  it('requires matching scoped moderator grants', () => {
    expect(permits('moderate',moderator,space,grant)).toBe(true);
    expect(permits('publish',moderator,space,grant)).toBe(true);
    expect(permits('moderate',moderator,space,null)).toBe(false);
    expect(permits('moderate',moderator,{...space,id:11},grant)).toBe(false);
    expect(permits('moderate',moderator,space,{...grant,uid:9})).toBe(false);
    expect(permits('publish',moderator,space,{...grant,canPublish:false})).toBe(false);
    expect(permits('publish',moderator,{...space,kind:'chat'},grant)).toBe(false);
    for (const action of ['createSpace','configureSpace','assignRole'] as const) expect(permits(action,moderator,space,grant)).toBe(false);
  });
  it('denies banned or invalid actors, including admins', () => {
    for (const action of writes) {
      expect(permits(action,{...admin,banned:true},space)).toBe(false);
      expect(permits(action,{...admin,uid:0},space)).toBe(false);
      expect(permits(action,{...admin,gid:7},space)).toBe(false);
    }
  });
  it('allows administrators to manage active spaces but not publish in archived spaces', () => {
    for (const action of writes) expect(permits(action,admin,space)).toBe(true);
    expect(permits('publish',admin,{...space,status:'archived'})).toBe(false);
    expect(permits('moderate',admin,{...space,status:'archived'})).toBe(false);
  });
});
