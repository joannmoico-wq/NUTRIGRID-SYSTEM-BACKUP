const FIELD_SELECTOR = 'input, select, textarea';
const SKIPPED_INPUT_TYPES = new Set([
  'button',
  'checkbox',
  'file',
  'hidden',
  'image',
  'radio',
  'reset',
  'submit',
]);

function getEligibleFormControl(target, root, skipCategoryForms) {
  if (!target.matches?.(FIELD_SELECTOR)) return null;
  const form = target.closest('form');
  if (!form || !root.contains(form)) return null;
  if (skipCategoryForms && form.classList.contains('category-record-form')) return null;
  return { control: target, form };
}

function canNavigateTo(control) {
  return control.matches(FIELD_SELECTOR) &&
    !control.disabled &&
    !control.readOnly &&
    !SKIPPED_INPUT_TYPES.has(control.type) &&
    control.getClientRects().length > 0;
}

export function attachFormFieldProgression(root, { skipCategoryForms = false } = {}) {
  const getCurrentControl = (target) =>
    getEligibleFormControl(target, root, skipCategoryForms);

  const handleInput = (event) => {
    const current = getCurrentControl(event.target);
    current?.control.removeAttribute('data-entry-complete');
  };

  const handleBlur = (event) => {
    const current = getCurrentControl(event.target);
    if (!current || current.control.disabled || current.control.readOnly) return;
    const value = String(current.control.value ?? '').trim();
    current.control.dataset.entryComplete = value && current.control.checkValidity()
      ? 'true'
      : 'false';
  };

  const handleKeyDown = (event) => {
    const current = getCurrentControl(event.target);
    if (
      event.key !== 'Enter' ||
      !current ||
      !current.control.matches('input, select') ||
      current.control.disabled ||
      current.control.readOnly ||
      SKIPPED_INPUT_TYPES.has(current.control.type)
    ) {
      return;
    }

    const { control, form } = current;
    if (!control.checkValidity()) {
      event.preventDefault();
      control.reportValidity();
      return;
    }
    if (String(control.value ?? '').trim() || control.dataset.optional === 'true') {
      control.dataset.entryComplete = String(control.value ?? '').trim() ? 'true' : 'false';
    }

    const controls = Array.from(form.elements);
    const currentIndex = controls.indexOf(control);
    const nextControl = controls.slice(currentIndex + 1).find(canNavigateTo);
    if (nextControl) {
      event.preventDefault();
      nextControl.focus();
    }
  };

  root.addEventListener('input', handleInput, true);
  root.addEventListener('change', handleInput, true);
  root.addEventListener('focusout', handleBlur, true);
  root.addEventListener('keydown', handleKeyDown, true);

  return () => {
    root.removeEventListener('input', handleInput, true);
    root.removeEventListener('change', handleInput, true);
    root.removeEventListener('focusout', handleBlur, true);
    root.removeEventListener('keydown', handleKeyDown, true);
  };
}
