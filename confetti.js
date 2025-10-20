// Simple confetti burst for beginners
// Call window.showConfetti() to trigger
function showConfetti() {
  const colors = ['#FFD700', '#1e90ff', '#f4c542', '#0f9d58', '#e74c3c'];
  const confettiCount = 80;
  const confetti = [];
  const body = document.body;
  for (let i = 0; i < confettiCount; i++) {
    const c = document.createElement('div');
    c.className = 'confetti';
    c.style.background = colors[Math.floor(Math.random() * colors.length)];
    c.style.left = Math.random() * 100 + 'vw';
    c.style.animationDelay = (Math.random() * 0.7) + 's';
    c.style.width = c.style.height = (8 + Math.random() * 6) + 'px';
    body.appendChild(c);
    confetti.push(c);
  }
  setTimeout(() => {
    confetti.forEach(c => c.remove());
  }, 2200);
}
window.showConfetti = showConfetti;
