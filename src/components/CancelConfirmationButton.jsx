import { useState } from 'react';
import ConfirmActionDialog from './ConfirmActionDialog';

export default function CancelConfirmationButton({
  onConfirm,
  hasData = true,
  children = 'Cancel',
  ...buttonProps
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        {...buttonProps}
        type={buttonProps.type || 'button'}
        onClick={() => {
          if (hasData) setOpen(true);
          else onConfirm();
        }}
      >
        {children}
      </button>
      <ConfirmActionDialog
        open={open}
        title="Do you want to cancel?"
        message=""
        confirmLabel="Yes"
        cancelLabel="No"
        zIndexClassName="z-[7000]"
        onCancel={() => setOpen(false)}
        onConfirm={() => {
          setOpen(false);
          onConfirm();
        }}
      />
    </>
  );
}
