import type { PeopleField } from "@/modules/equipe/ui/form";
import { LESSON_KIND, TRACK_CATEGORY } from "@/lib/people";

export function trackFields(roles: [string, string][]): PeopleField[] {
  return [
    { name: "title", label: "Título" }, { name: "category", label: "Tema", type: "select", options: Object.entries(TRACK_CATEGORY).map(([k, v]) => [k, v.label]) },
    { name: "description", label: "Descrição", type: "textarea" }, { name: "position", label: "Ordem", type: "number" },
    { name: "published", label: "Publicada (visível para a equipe)", type: "checkbox" },
    { name: "required_role_ids", label: "Obrigatória para os cargos", type: "multi", options: roles },
  ];
}
export function lessonFields(): PeopleField[] {
  return [
    { name: "track_id", label: "", type: "hidden" }, { name: "title", label: "Título da aula", span: 2 },
    { name: "kind", label: "Formato", type: "select", options: Object.entries(LESSON_KIND) }, { name: "position", label: "Ordem", type: "number" },
    { name: "video_url", label: "Link do vídeo (YouTube, Vimeo ou outro https)", span: 2 },
    { name: "scheduled_at", label: "Data e hora (aula presencial/ao vivo)", type: "datetime" }, { name: "location", label: "Local ou link da chamada" },
    { name: "duration_min", label: "Duração (min)", type: "number" },
    { name: "body", label: "Conteúdo", type: "textarea", rows: 12, hint: "Texto da aula. Para documentos, anexe os arquivos depois de salvar." },
  ];
}
