/**
 * jsdom ships `<dialog>` but not its modal methods, which `AccessibleDialog` calls. Polyfill the
 * two methods it uses so component tests can mount dialogs; real browsers use the native methods.
 */
interface DialogElementLike extends HTMLElement {
  open: boolean;
  showModal?: () => void;
  close?: () => void;
}

const DialogCtor = (globalThis as unknown as { HTMLDialogElement?: { prototype: DialogElementLike } }).HTMLDialogElement;

if (DialogCtor) {
  if (typeof DialogCtor.prototype.showModal !== 'function') {
    DialogCtor.prototype.showModal = function showModal(this: DialogElementLike) {
      this.open = true;
    };
  }
  if (typeof DialogCtor.prototype.close !== 'function') {
    DialogCtor.prototype.close = function close(this: DialogElementLike) {
      this.open = false;
      this.dispatchEvent(new Event('close'));
    };
  }
}
