export const el=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T;
export const button=(id:string)=>el<HTMLButtonElement>(id);
export const select=(id:string)=>el<HTMLSelectElement>(id);
export function write(id:string,value:string){
  const node=el(id);
  if(node.textContent!==value)node.textContent=value;
}
export function choices(node:HTMLSelectElement,items:[string,string][],value:string){
  const previous=node.value;
  if(node.options.length!==items.length||items.some(([id,label],i)=>node.options[i].value!==id||node.options[i].text!==label)){
    node.replaceChildren(...items.map(([id,label])=>new Option(label,id)));
    node.value=previous;
  }
  if(items.some(([id])=>id===value))node.value=value;
  else if(node.selectedIndex<0&&items.length)node.selectedIndex=0;
}
