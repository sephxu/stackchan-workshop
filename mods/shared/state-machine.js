export const STATES = ['idle', 'happy', 'disturbed', 'sleepy'];

// A single deadline prevents an earlier reaction from resetting a newer one.
export function createStateMachine({ idleMs = 15000, onChange = () => {} } = {}) {
  let state = 'idle';
  let enteredAt = 0;
  let lastActivity = 0;
  let deadline = 0;

  const enter = (next, time, cause) => {
    state = next;
    enteredAt = time;
    deadline = next === 'happy' ? time + 3500 : next === 'disturbed' ? time + 3000 : 0;
    onChange({ state, enteredAt, lastActivity, cause, idleMs });
  };

  return {
    get state() { return state; },
    get enteredAt() { return enteredAt; },
    get lastActivity() { return lastActivity; },
    activity(time) {
      if (state !== 'sleepy') lastActivity = time;
    },
    send(event, time) {
      if (!['tap', 'pet', 'shake', 'sleep', 'reset'].includes(event)) return false;
      lastActivity = time;
      const next = event === 'reset'
        ? 'idle'
        : event === 'sleep'
          ? 'sleepy'
          : event === 'pet'
            ? 'happy'
            : event === 'tap' && state === 'sleepy'
              ? 'idle'
              : 'disturbed';
      enter(next, time, event);
      return true;
    },
    tick(time) {
      if (state !== 'sleepy' && time - lastActivity >= idleMs) {
        enter('sleepy', time, 'inactivity');
      } else if (deadline && time >= deadline) {
        enter('idle', time, 'reaction-ended');
      }
    },
  };
}
