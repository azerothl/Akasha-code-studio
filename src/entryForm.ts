export const entryForm = `import { useState } from "react";

export type Entry = { label: string; cents: number; type: "Revenu" | "Dépense"; category: string };
export type Operation = Entry & {id: string};
type Props = {
  categories: string[];
  onAdd: (entry: Entry) => void;
  onRemove: (id: string) => void;
  filter: string;
  onFilter: (category: string) => void;
  items: Operation[];
  income: number;
  expenses: number;
  balance: number;
};

const euros = (cents: number) => (cents / 100).toFixed(2) + " €";

export function LedgerView({categories, onAdd, onRemove, filter, onFilter, items, income, expenses, balance}: Props) {
  const [label, setLabel] = useState("");
  const [amount, setAmount] = useState("");
  const [type, setType] = useState<Entry["type"]>("Revenu");
  const [category, setCategory] = useState(categories[0]);
  return <main>
    <h1>Mon budget</h1>
    <section aria-label="Bilan global" className="ledger-totals">
      <p>Revenus : <strong>{euros(income)}</strong></p>
      <p>Dépenses : <strong>{euros(expenses)}</strong></p>
      <p>Solde : <strong style={{color: balance < 0 ? "#a22c33" : "#08664e"}}>{euros(balance)}</strong></p>
    </section>
    <form onSubmit={event => {
      event.preventDefault();
      onAdd({label, cents: Math.round(Number(amount) * 100), type, category});
      if (label.trim() && Number(amount) > 0) {
        setLabel("");
        setAmount("");
      }
    }}>
      <label>Libellé<input pattern=".*\\S.*" title="Saisir un libellé non vide" value={label} onChange={e => setLabel(e.target.value)} required /></label>
      <label>Montant (€)<input type="number" min="0.01" step="0.01" value={amount} onChange={e => setAmount(e.target.value)} required /></label>
      <label>Type<select aria-label="Type" value={type} onChange={e => setType(e.target.value as Entry["type"])}>
        <option>Revenu</option><option>Dépense</option>
      </select></label>
      <label>Catégorie<select aria-label="Catégorie" value={category} onChange={e => setCategory(e.target.value)}>
        {categories.map(c => <option key={c}>{c}</option>)}
      </select></label>
      <button type="submit">Ajouter</button>
    </form>
    <h2>Opérations</h2>
    <label>Filtre<select aria-label="Filtre" value={filter} onChange={e => onFilter(e.target.value)}>
      <option>Toutes</option>{categories.map(c => <option key={c}>{c}</option>)}
    </select></label>
    {!items.length && <p>Aucune opération à afficher.</p>}
    <ul>{items.map(item => <li key={item.id}>
      <strong>{item.label}</strong> · {item.category} · {item.type} · {euros(item.cents)}
      <button type="button" onClick={() => onRemove(item.id)}>Supprimer</button>
    </li>)}</ul>
  </main>;
}
`;
