import { courseOptions } from "@/domain/courses";
import type { SearchFilters } from "@/domain/search";

export function SearchForm({
  filters,
  action,
  idPrefix,
  hidden,
}: {
  filters: SearchFilters;
  action: string;
  idPrefix: string;
  hidden?: readonly { name: string; value: string }[];
}) {
  const courses = courseOptions(filters.course);
  return (
    <form
      key={`${filters.query}|${filters.course ?? ""}|${filters.hideMushrooms ? "hide" : "show"}`}
      action={action}
      method="get"
      className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_14rem_auto_auto] sm:items-end"
    >
      {hidden?.map((field) => (
        <input key={field.name} type="hidden" name={field.name} value={field.value} />
      ))}
      <div>
        <label htmlFor={`${idPrefix}-q`}>Search recipes</label>
        <input id={`${idPrefix}-q`} name="q" type="search" defaultValue={filters.query} />
      </div>
      <div>
        <label htmlFor={`${idPrefix}-c`}>Course</label>
        <select id={`${idPrefix}-c`} name="c" defaultValue={filters.course ?? ""}>
          <option value="">All courses</option>
          {courses.map((course) => (
            <option key={course} value={course}>
              {course}
            </option>
          ))}
        </select>
      </div>
      <label className="flex items-center gap-2 pb-2" htmlFor={`${idPrefix}-m`}>
        <input id={`${idPrefix}-m`} name="m" type="checkbox" value="hide" defaultChecked={filters.hideMushrooms} />
        Hide mushrooms
      </label>
      <button type="submit" className="rounded-md bg-tomato px-4 py-2 text-paper hover:bg-tomato/90">
        Search
      </button>
      <input className="hidden" type="hidden" name="m" value="show" />
    </form>
  );
}
