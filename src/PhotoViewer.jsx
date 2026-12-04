import React, { useRef } from "react";
import { Icon } from "./ui";

export default function PhotoViewer({ src, name, demo = true }) {
  const dialog = useRef(null);
  return <>
    <button type="button" className="detail-photo photo-trigger" aria-label={`Открыть фотографию: ${name}`} onClick={() => dialog.current.showModal()}>
      <img src={src} alt={name} fetchPriority="high" /><span><Icon name="expand" size={16} /> Рассмотреть пространство</span>
    </button>
    <dialog ref={dialog} className="photo-dialog" aria-label={`Фотография площадки ${name}`} onClick={(event) => { if (event.target === event.currentTarget) dialog.current.close(); }}>
      <div className="photo-dialog-bar"><span>{name} <small>{demo ? 'Визуальный пример пространства' : 'Фотография, предоставленная владельцем'}</small></span><button aria-label="Закрыть фотографию" onClick={() => dialog.current.close()}><Icon name="close" size={22} /></button></div>
      <img src={src} alt={name} />
    </dialog>
  </>;
}
