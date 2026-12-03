const template = document.querySelector<HTMLTemplateElement>("#answer-tick")!;

export function createAnswerTick(animate: boolean) {
  const tick = template.content.firstElementChild!.cloneNode(true) as SVGSVGElement;
  if (animate) tick.classList.add("fresh-ink");
  return tick;
}
