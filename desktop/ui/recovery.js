const form = document.getElementById('form');
const errorBox = document.getElementById('error');
const result = document.getElementById('result');

document.getElementById('close').addEventListener('click', () => window.close());

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  errorBox.hidden = true;
  result.hidden = true;
  const button = document.getElementById('go');
  button.disabled = true;
  try {
    const answer = await window.recovery.run(document.getElementById('email').value.trim(), document.getElementById('code').value.trim());
    if (answer.ok) {
      document.getElementById('password').textContent = answer.password;
      result.hidden = false;
    } else {
      errorBox.textContent = answer.message;
      errorBox.hidden = false;
    }
  } catch {
    errorBox.textContent = 'No se pudo completar la operación. Inténtalo de nuevo.';
    errorBox.hidden = false;
  } finally {
    button.disabled = false;
  }
});
