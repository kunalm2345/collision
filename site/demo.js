const start = document.querySelector('#start');
const screenBody = document.querySelector('#screen');
const form = document.querySelector('form');
const input = document.querySelector('#prompt');
const error = document.querySelector('#error');
const run = document.querySelector('#run');
const tasks = document.querySelector('#tasks');
const summary = document.querySelector('#summary');
const again = document.querySelector('#again');

// Frames captured from the Ink TUI with mock task events. The text version
// also serves small screens, screen readers, and interactive prompts.
const steps = [
  ['install', 'Install Acme SDK', 'bash(pnpm add @acme/js)'],
  ['configure', 'Configure Acme initialization', 'write(app/providers.tsx)'],
  ['verify', 'Verify build and types', 'bash(pnpm build)'],
  ['report', 'Write setup summary', ''],
];
const frames = steps.map(([name]) => {
  const frame = new Image(1400, 415);
  frame.alt = '';
  frame.src = name + '.png';
  frame.className = 'frame';
  frame.hidden = true;
  frame.onload = () => frame.classList.add('ready');
  start.after(frame);
  return frame;
});

let timer;

start.addEventListener('click', () => play(0));
document.addEventListener('keydown', (event) => {
  if (event.key !== 'Enter' || event.repeat || event.defaultPrevented || event.isComposing ||
      event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return;
  if (event.target === document.body && !start.hidden) {
    event.preventDefault();
    start.click();
  }
});

input.addEventListener('input', () => { error.textContent = ''; });

function showTasks(index, detail) {
  frames.forEach((frame, i) => { frame.hidden = i !== index || detail !== undefined; });
  tasks.replaceChildren();
  steps.slice(0, index + 1).forEach(([, label, tool], i) => {
    const row = document.createElement('li');
    const action = detail ?? tool;
    row.textContent = i < index ? '[ok] ' + label : '[..] ' + label + (action ? ' · ' + action : '');
    tasks.append(row);
  });
}

function ask() {
  showTasks(1, 'ask_user');
  form.hidden = false;
  input.value = '';
  error.textContent = '';
  const bounds = screenBody.getBoundingClientRect();
  if (document.activeElement === document.body && bounds.bottom > 0 && bounds.top < window.innerHeight) {
    input.focus({ preventScroll: true });
    input.scrollIntoView({ block: 'nearest' });
  }
}

function play(index, tracking) {
  form.hidden = true;
  start.hidden = true;
  run.hidden = false;
  if (index === steps.length) {
    showTasks(index);
    summary.hidden = false;
    summary.textContent = 'Summary\nInstalled @acme/js and updated app/providers.tsx.\n' +
      'Automatic page tracking is ' + (tracking ? 'on' : 'off') + '. Build passed.';
    again.hidden = false;
    return;
  }
  showTasks(index);
  timer = setTimeout(() => {
    if (index === 0) ask();
    else play(index + 1, tracking);
  }, 1500);
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  const answer = input.value.trim();
  if (/^(y(es)?|no?)?$/i.test(answer)) {
    play(1, !/^n/i.test(answer));
  } else {
    error.textContent = 'Enter y or n.';
    input.focus();
    input.select();
  }
});

function reset() {
  clearTimeout(timer);
  frames.forEach(frame => { frame.hidden = true; });
  run.hidden = summary.hidden = form.hidden = again.hidden = true;
  start.hidden = false;
  start.focus({ preventScroll: true });
}

document.querySelector('#reset').addEventListener('click', reset);
again.addEventListener('click', () => {
  reset();
  play(0);
});
