import { AnimationGroup } from '@babylonjs/core';

export type AnimKey =
  | 'idle'
  | 'walk'
  | 'run'
  | 'walkBack'
  | 'crouch'
  | 'crouchWalk'
  | 'aim'
  | 'shoot'
  | 'death';

export class CharacterAnimator {
  private clips: Partial<Record<AnimKey, AnimationGroup>> = {};
  private allGroups: AnimationGroup[] = [];
  private currentKey: AnimKey = 'idle';
  private weights: Map<AnimationGroup, number> = new Map();
  private isDead = false;

  constructor(animationGroups: AnimationGroup[]) {
    this.allGroups = animationGroups;

    for (const group of animationGroups) {
      group.stop();
      this.weights.set(group, 0);
      const name = group.name.toLowerCase();

      if (name.includes('death') || name.includes('die')) {
        this.clips.death = group;
      } else if (name.includes('shoot') || name.includes('fire')) {
        this.clips.shoot = group;
      } else if (name.includes('aim')) {
        this.clips.aim = group;
      } else if (name.includes('back')) {
        this.clips.walkBack = group;
      } else if (name.includes('crouch') && (name.includes('forward') || name.includes('walk'))) {
        this.clips.crouchWalk = group;
      } else if (name.includes('crouch')) {
        this.clips.crouch = group;
      } else if (name.includes('run') || name.includes('jog')) {
        this.clips.run = group;
      } else if (name.includes('walk')) {
        this.clips.walk = group;
      } else if (name.includes('idle')) {
        this.clips.idle = group;
      }
    }

    // Fallbacks if a rig lacks a specific clip
    if (!this.clips.idle && animationGroups.length > 0) {
      this.clips.idle = animationGroups[0];
    }
    if (!this.clips.walk) {
      this.clips.walk = this.clips.run || this.clips.idle;
    }
    if (!this.clips.run) {
      this.clips.run = this.clips.walk || this.clips.idle;
    }
    if (!this.clips.crouch) {
      this.clips.crouch = this.clips.idle;
    }
    if (!this.clips.walkBack) {
      this.clips.walkBack = this.clips.walk || this.clips.idle;
    }
    if (!this.clips.aim) {
      this.clips.aim = this.clips.idle;
    }
    if (!this.clips.shoot) {
      this.clips.shoot = this.clips.aim || this.clips.idle;
    }

    // Start in idle immediately
    if (this.clips.idle) {
      this.clips.idle.start(true, 1.0);
      this.clips.idle.setWeightForAllAnimatables(1.0);
      this.weights.set(this.clips.idle, 1.0);
    }
  }

  public play(key: AnimKey, speedRatio = 1.0) {
    if (this.isDead && key !== 'death') return;
    if (key === 'death') {
      this.isDead = true;
    }

    this.currentKey = key;
    const targetGroup = this.clips[key] || this.clips.idle;
    if (!targetGroup) return;

    const loop = key !== 'death';
    if (!targetGroup.isPlaying) {
      targetGroup.start(loop, speedRatio);
    } else {
      targetGroup.speedRatio = speedRatio;
    }
  }

  public triggerShootPulse() {
    if (this.isDead) return;
    const shootGroup = this.clips.shoot;
    if (shootGroup) {
      shootGroup.stop();
      shootGroup.start(true, 1.45);
      this.currentKey = 'shoot';
    }
  }

  public resetAlive() {
    this.isDead = false;
    for (const g of this.allGroups) {
      g.stop();
      g.setWeightForAllAnimatables(0);
      this.weights.set(g, 0);
    }
    this.currentKey = 'idle';
    if (this.clips.idle) {
      this.clips.idle.start(true, 1.0);
      this.clips.idle.setWeightForAllAnimatables(1.0);
      this.weights.set(this.clips.idle, 1.0);
    }
  }

  public update(dt: number) {
    const targetGroup = this.clips[this.currentKey] || this.clips.idle;
    const blendSpeed = Math.min(1, dt * 10);

    for (const group of this.allGroups) {
      const currentW = this.weights.get(group) ?? 0;
      const targetW = group === targetGroup ? 1 : 0;
      const nextW = currentW + (targetW - currentW) * blendSpeed;

      if (nextW < 0.01 && targetW === 0) {
        this.weights.set(group, 0);
        group.setWeightForAllAnimatables(0);
        if (group.isPlaying && group !== this.clips.death) {
          group.stop();
        }
      } else {
        const clamped = Math.min(1, Math.max(0, nextW));
        this.weights.set(group, clamped);
        group.setWeightForAllAnimatables(clamped);
      }
    }
  }

  public getCurrentKey(): AnimKey {
    return this.currentKey;
  }
}
