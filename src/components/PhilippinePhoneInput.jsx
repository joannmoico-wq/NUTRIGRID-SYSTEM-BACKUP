import React from 'react';
import { toPhilippineMobileInput, toPhilippineMobileStorageValue } from '../utils/contactNumber';

export default function PhilippinePhoneInput({
  value,
  onChange,
  className = '',
  id,
  required = false,
  autoComplete = 'tel',
  placeholder = '9XXXXXXXXX',
  'aria-invalid': ariaInvalid,
  'aria-describedby': ariaDescribedBy,
}) {
  return (
    <div className={`flex items-center ${className}`}>
      <span className="shrink-0 border-r border-inherit px-3 py-2 text-sm font-semibold text-gray-500" aria-hidden="true">
        +63
      </span>
      <input
        id={id}
        type="tel"
        inputMode="numeric"
        autoComplete={autoComplete}
        value={toPhilippineMobileInput(value)}
        onChange={(event) => {
          if (toPhilippineMobileInput(event.target.value).length > 10) return;
          onChange(toPhilippineMobileStorageValue(event.target.value));
        }}
        pattern="9[0-9]{9}"
        title="Enter exactly 10 digits after +63, starting with 9."
        placeholder={placeholder}
        required={required}
        aria-label="Philippine mobile number"
        aria-invalid={ariaInvalid}
        aria-describedby={ariaDescribedBy}
        className="min-w-0 flex-1 border-0 bg-transparent px-3 py-2 text-sm text-inherit outline-none focus:ring-0"
      />
    </div>
  );
}
