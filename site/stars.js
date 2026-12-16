async function updateStars() {
  try {
    const response = await fetch('https://api.github.com/repos/kunalm2345/collision');
    if (!response.ok) return;

    const { stargazers_count: stars } = await response.json();
    if (!Number.isInteger(stars) || stars < 0) return;
    document.querySelector('#count').textContent = stars.toLocaleString('en');
    document.querySelector('.github').setAttribute('aria-label',
      `Collision on GitHub, ${stars} ${stars === 1 ? 'star' : 'stars'}`);
  } catch {
    // Keep the count from publication when GitHub is unreachable.
  }
}

updateStars();
