'use client';
import {useLayoutEffect,useRef} from 'react';
import {canDownload} from '@/lib/file-room';
import PdfPages from '../pdf-pages';

/** A PDF preview that empties itself before it is taken away: Chrome's PDF viewer, removed while showing a document, raises an error in the page. */
export default function PdfFrame({title,src}:{title:string;src:string}){
 const ref=useRef<HTMLIFrameElement>(null);
 useLayoutEffect(()=>{const f=ref.current;return()=>{if(f)f.src='about:blank'}},[]);
 if(!canDownload())return <div className="file-preview pdf-pages-frame"><PdfPages src={src} title={title}/></div>;
 return <iframe ref={ref} className="file-preview" title={title} src={src}/>;
}
