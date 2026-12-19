
// Controlled presentation only. The project implements mutations, filtering and storage.
export const checklistView = `import { useState } from 'react';

export type Item = { id: string; text: string; completed: boolean };
export type Filter = 'Toutes' | 'Actives' | 'Terminées';

interface Props {
  title: string;
  items: Item[];
  filter: Filter;
  onFilter: (filter: Filter) => void;
  onAdd: (text: string) => void;
  onToggle: (id: string) => void;
  onRemove: (id: string) => void;
}

export function ChecklistView(props: Props) {
  const [text, setText] = useState('');
  return <main>
    <h1>{props.title}</h1>
    <form onSubmit={event => {
      event.preventDefault();
      props.onAdd(text);
      setText('');
    }}>
      <input aria-label="Nouvelle tâche" placeholder="Nouvelle tâche" value={text}
        onChange={event => setText(event.target.value)} />
      <button type="submit">Ajouter</button>
    </form>
    <nav aria-label="Filtrer les tâches" style={{marginBlock:'1rem'}}>
      {(['Toutes', 'Actives', 'Terminées'] as const).map(name =>
        <button key={name} aria-pressed={props.filter === name}
          onClick={() => props.onFilter(name)}>{name}</button>)}
    </nav>
    <ul>{props.items.map(item =>
      <li key={item.id} className={item.completed ? 'completed' : ''}>
        <label><input type="checkbox" checked={item.completed}
          onChange={() => props.onToggle(item.id)} />{item.text}</label>
        <button aria-label={'Supprimer ' + item.text}
          onClick={() => props.onRemove(item.id)}>Supprimer</button>
      </li>)}</ul>
  </main>;
}
`;
