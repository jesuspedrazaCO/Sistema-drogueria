const form = document.getElementById('form');
const errorBox = document.getElementById('error');
const result = document.getElementById('result');
const modeCode = document.getElementById('modeCode');
const modeSupport = document.getElementById('modeSupport');
let support = false;

function setMode(useSupport) {
  support = useSupport;
  modeCode.hidden = useSupport;
  modeSupport.hidden = !useSupport;
  errorBox.hidden = true;
}

document.getElementById('close').addEventListener('click', () => window.close());
document.getElementById('lost').addEventListener('click', async (event) => {
  event.preventDefault();
  setMode(true);
  document.getElementById('challenge').textContent = await window.recovery.challenge();
});
document.getElementById('haveCode').addEventListener('click', (event) => {
  event.preventDefault();
  setMode(false);
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  errorBox.hidden = true;
  result.hidden = true;
  const code = document.getElementById('code').value.trim();
  const response = document.getElementById('response').value.trim();
  if (support ? !response : !code) {
    errorBox.textContent = support ? 'Pega el código de respuesta.' : 'Escribe el código de recuperación.';
    errorBox.hidden = false;
    return;
  }
  const button = document.getElementById('go');
  button.disabled = true;
  try {
    const answer = await window.recovery.run(document.getElementById('email').value.trim(), support ? '' : code, support ? response : '');
    if (answer.ok) {
      document.getElementById('who').textContent = answer.email;
      document.getElementById('password').textContent = answer.password;
      document.getElementById('newCode').textContent = answer.newCode;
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
