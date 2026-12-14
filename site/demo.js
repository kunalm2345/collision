const copy = document.querySelector('#copy');
const command = copy.querySelector('code').textContent;
const feedback = document.querySelector('#feedback');
const screenBody = document.querySelector('#screen');
const banner = document.querySelector('#banner');
const form = document.querySelector('form');
const question = form.querySelector('label');
const input = document.querySelector('#prompt');
const paste = document.querySelector('#paste');
const enter = document.querySelector('#enter');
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
  screenBody.prepend(frame);
  return frame;
});

let timer;
let copyTimer;
let copied = false;

function updateInput() {
  error.textContent = '';
  paste.hidden = !copied || !question.hidden || !!input.value;
  enter.hidden = question.hidden && !input.value;
}

function focusPrompt() {
  input.focus({ preventScroll: true });
  input.scrollIntoView({ block: 'nearest' });
}

copy.addEventListener('click', async () => {
  copied = true;
  if (!form.hidden && question.hidden) {
    input.value = '';
    updateInput();
    focusPrompt();
  }
  let result = 'Copied';
  try {
    await navigator.clipboard.writeText(command);
  } catch {
    result = 'Use Paste below';
  }
  feedback.textContent = result;
  clearTimeout(copyTimer);
  copyTimer = setTimeout(() => { feedback.textContent = ''; }, 1800);
});

paste.addEventListener('click', () => {
  input.value = command;
  updateInput();
  focusPrompt();
});
input.addEventListener('input', updateInput);
screenBody.addEventListener('click', (event) => {
  if (!form.hidden && !event.target.closest('button') && !window.getSelection().toString()) {
    input.focus();
  }
});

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
  question.hidden = false;
  input.value = '';
  input.placeholder = 'Y/n';
  input.removeAttribute('aria-label');
  updateInput();
  const bounds = screenBody.getBoundingClientRect();
  if (document.activeElement === document.body && bounds.bottom > 0 && bounds.top < window.innerHeight) {
    focusPrompt();
  }
}

function play(index, tracking) {
  form.hidden = true;
  banner.hidden = true;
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
  if (question.hidden) {
    if (answer.replace(/^\$\s*/, '').replace(/\s+/g, ' ') !== command) {
      error.textContent = 'Run ' + command + ' to start the demo.';
    } else {
      play(0);
      return;
    }
  } else if (/^(y(es)?|no?)?$/i.test(answer)) {
    play(1, !/^n/i.test(answer));
    return;
  } else {
    error.textContent = 'Enter y or n.';
  }
  input.select();
});

function reset() {
  clearTimeout(timer);
  frames.forEach(frame => { frame.hidden = true; });
  run.hidden = summary.hidden = question.hidden = again.hidden = true;
  banner.hidden = form.hidden = false;
  input.setAttribute('aria-label', 'Demo terminal command');
  input.placeholder = 'Paste command here';
  input.value = '';
  updateInput();
  focusPrompt();
}

document.querySelector('#reset').addEventListener('click', reset);
again.addEventListener('click', reset);
