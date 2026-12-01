import React, { useEffect, useRef } from 'react';
import { attachFormFieldProgression } from '../utils/formFieldProgression';

const FormFieldProgression = () => {
  const markerRef = useRef(null);

  useEffect(() => {
    const root = markerRef.current?.closest('[data-form-field-progression]');
    if (!root) return undefined;
    return attachFormFieldProgression(root, { skipCategoryForms: true });
  }, []);

  return <span ref={markerRef} hidden />;
};

export default FormFieldProgression;
