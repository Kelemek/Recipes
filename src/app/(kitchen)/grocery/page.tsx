import { GroceryBoard } from "@/components/grocery-board";
import { getOpenGroceryList, listGroceryItems, listGrocerySuggestions } from "@/server/queries";

export default async function GroceryPage() {
  const list = await getOpenGroceryList();
  const [items, suggestions] = await Promise.all([
    list ? listGroceryItems(list.id) : Promise.resolve([]),
    listGrocerySuggestions(),
  ]);
  return (
    <div className="grid gap-6">
      <div>
        <h1 className="text-4xl">Grocery list</h1>
        <p>One shared list. Hold an item to keep it for the next trip.</p>
      </div>
      <GroceryBoard items={items} suggestions={suggestions} />
    </div>
  );
}
