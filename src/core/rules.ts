// Rules between components that the schema cannot express: what a component needs to have an effect,
// what it conflicts with and which items it is meant for.
import { COMPONENT, TRANSIENT, closest, type Engine, type Fix, type FixOp, type Issue } from './engine.ts';
import { full, short } from './data.ts';
import { initialValue } from './presets.ts';
import { clone, get, isObj, items, num, set, type Obj, type Path, type Val } from './value.ts';

export interface Context {
	/** Values keyed by the id as written; removed components start with `!` */
	components: Obj;
	itemId?: string;
	count?: number;
	/** Exact predicate (`components` of an item predicate): no removals, no dependencies */
	predicate?: boolean;
}

interface Requirement {
	needs: string[];
	/** any of them is enough */
	any?: boolean;
	since?: string;
	until?: string;
	level: 'warning' | 'info';
	why: string;
	/** add automatically when the component is added in the editor */
	auto?: boolean;
	/** items for which the requirement does not apply */
	unless?: RegExp;
	/** components of the item that make the requirement irrelevant */
	unlessHas?: string[];
}

export const REQUIREMENTS: Record<string, Requirement[]> = {
	max_damage: [{ needs: ['damage'], level: 'warning', auto: true, why: '내구도가 닳으려면 max_damage와 damage가 모두 있어야 합니다' }],
	damage: [{ needs: ['max_damage'], level: 'warning', auto: true, why: 'max_damage가 없으면 damage는 효과가 없습니다' }],
	food: [{ needs: ['consumable'], since: '1.21.2', level: 'warning', auto: true, why: '1.21.2부터 먹으려면 consumable도 있어야 합니다' }],
	potion_duration_scale: [{ needs: ['potion_contents'], level: 'warning', auto: true, why: 'potion_contents의 효과 지속 시간을 조절하는 컴포넌트입니다' }],
	potion_contents: [{ needs: ['consumable'], since: '1.21.2', level: 'info', why: '마셔서 효과를 받으려면 consumable이 필요합니다', unless: /^(splash_potion|lingering_potion|tipped_arrow)$/ }],
	ominous_bottle_amplifier: [{ needs: ['consumable'], since: '1.21.2', level: 'info', auto: true, why: '마셔서 효과를 받으려면 consumable이 필요합니다' }],
	suspicious_stew_effects: [{ needs: ['consumable'], since: '1.21.2', level: 'info', auto: true, why: '먹어서 효과를 받으려면 consumable이 필요합니다' }],
	repairable: [{ needs: ['max_damage'], level: 'warning', auto: true, why: '내구도가 있는 아이템만 수리할 수 있습니다' }],
	unbreakable: [{ needs: ['max_damage'], level: 'info', why: '내구도가 없는 아이템에는 효과가 없습니다' }],
	glider: [{ needs: ['equippable'], level: 'warning', auto: true, why: '장착할 수 있어야 활공할 수 있습니다' }],
	enchantable: [{ needs: ['enchantments'], level: 'warning', why: 'enchantments 컴포넌트가 제거된 아이템에는 마법을 부여할 수 없습니다' }],
	trim: [{ needs: ['equippable'], since: '1.21.2', level: 'info', why: '갑옷 장식은 장착 가능한 아이템에 표시됩니다' }],
	use_remainder: [{ needs: ['consumable'], level: 'info', why: '사용 후 남는 아이템은 소모되는 아이템에서만 나옵니다', unlessHas: ['use_remainder'] }],
	use_effects: [{ needs: ['consumable', 'blocks_attacks', 'kinetic_weapon'], any: true, level: 'info', why: '사용(우클릭 유지) 동작이 있는 아이템에서만 효과가 있습니다', unless: /^(bow|crossbow|trident|spyglass|brush|goat_horn|shield|bundle|.*_bundle)$/ }],
	map_decorations: [{ needs: ['map_id'], level: 'info', why: '표시할 지도(map_id)가 필요합니다' }],
};

/** Components whose behaviour is hard coded to certain items. */
export const ITEM_AFFINITY: Record<string, RegExp> = {
	charged_projectiles: /^crossbow$/,
	bundle_contents: /bundle$/,
	map_id: /^filled_map$/, map_color: /^filled_map$/, map_decorations: /^filled_map$/,
	written_book_content: /^written_book$/,
	writable_book_content: /^writable_book$/,
	fireworks: /^firework_rocket$/,
	firework_explosion: /^firework_star$/,
	lodestone_tracker: /^compass$/,
	bees: /^(beehive|bee_nest)$/,
	bucket_entity_data: /_bucket$/,
	debug_stick_state: /^debug_stick$/,
	recipes: /^knowledge_book$/,
	base_color: /^shield$/,
	banner_patterns: /(_banner|^shield)$/,
	pot_decorations: /^decorated_pot$/,
	stored_enchantments: /^enchanted_book$/,
	instrument: /^goat_horn$/,
	note_block_sound: /^player_head$/,
	profile: /^player_head$/,
	container: /(chest|shulker_box|barrel|hopper|dispenser|dropper|furnace|smoker|campfire|crafter|decorated_pot|bookshelf|brewing_stand|shelf)$/,
	container_loot: /(chest|shulker_box|barrel|hopper|dispenser|dropper|crafter|decorated_pot|suspicious_sand|suspicious_gravel)$/,
	lock: /(chest|shulker_box|barrel|hopper|dispenser|dropper|furnace|smoker|crafter|brewing_stand|beacon)$/,
	'painting/variant': /^painting$/,
	intangible_projectile: /^(arrow|spectral_arrow|tipped_arrow|trident|firework_rocket)$/,
};
const BLOCK_ONLY = new Set(['block_state', 'block_entity_data']);

const RENAMED: Record<string, { to: string; value?: (v: Val) => Val }> = {
	fire_resistant: { to: 'damage_resistant', value: () => ({ types: '#minecraft:is_fire' }) },
	hide_tooltip: { to: 'tooltip_display', value: () => ({ hide_tooltip: true }) },
	hide_additional_tooltip: { to: 'tooltip_display' },
	swing_animation: { to: 'attack_animation', value: (v) => v },
};

/** Effective view of an item: explicit components on top of the item's defaults. */
export class Effective {
	readonly defaults?: Obj;
	private set = new Map<string, Val>();
	private removed = new Set<string>();
	constructor(readonly engine: Engine, readonly ctx: Context) {
		this.defaults = engine.data.defaults(ctx.itemId);
		for (const [k, v] of Object.entries(ctx.components)) {
			if (k.startsWith('!')) this.removed.add(short(k.slice(1)));
			else this.set.set(short(k), v);
		}
	}
	/** true / false, or undefined when the item (and so its defaults) is unknown */
	has(id: string): boolean | undefined {
		if (this.set.has(id)) return true;
		if (this.removed.has(id)) return false;
		return this.defaults ? id in this.defaults : undefined;
	}
	explicit(id: string) { return this.set.has(id); }
	get(id: string): Val | undefined {
		if (this.set.has(id)) return this.set.get(id);
		if (this.removed.has(id)) return undefined;
		return this.defaults?.[id];
	}
}

/** Key to use for a component that is added to the map: keeps the namespace style. */
export function keyFor(components: Obj, id: string): string {
	const existing = Object.keys(components).find((k) => short(k.replace(/^!/, '')) === id && !k.startsWith('!'));
	return existing ?? full(id);
}

function requirementActive(engine: Engine, r: Requirement) {
	return (!r.since || engine.data.atLeast(r.since)) && (!r.until || !engine.data.atLeast(r.until)) && r.needs.some((n) => engine.componentDispatch(n));
}
function unmet(e: Effective, id: string, r: Requirement): string[] {
	if (!requirementActive(e.engine, r)) return [];
	if (r.unless && e.ctx.itemId && r.unless.test(short(e.ctx.itemId))) return [];
	if (r.unlessHas?.some((h) => e.defaults && h in e.defaults)) return [];
	// `undefined`: the base item is unknown and may already provide it
	const missing = r.needs.filter((n) => !e.has(n));
	if (r.any) return missing.length === r.needs.length ? [r.needs[0]] : [];
	return missing;
}
/** Everything that has to change together with adding `id` (dependencies, conflict resolution). */
export function additionOps(engine: Engine, ctx: Context, id: string): { ops: FixOp[]; notes: string[] } {
	const components: Obj = { ...ctx.components };
	const ops: FixOp[] = [];
	const notes: string[] = [];
	const put = (cid: string, value: Val) => {
		for (const k of Object.keys(components)) if (k.startsWith('!') && short(k.slice(1)) === cid) { delete components[k]; ops.push({ path: [k] }); }
		const key = keyFor(components, cid);
		components[key] = value;
		ops.push({ path: [key], value });
	};
	const add = (cid: string, depth: number) => {
		const e = new Effective(engine, { ...ctx, components });
		// Start from the item's own value when it has one, so that editing it is incremental
		const def = e.defaults?.[cid];
		const usable = def !== undefined && def !== null && !(isObj(def) && !Object.keys(def).length && !['consumable'].includes(cid)) && !(Array.isArray(def) && !def.length);
		put(cid, usable && cid !== 'max_stack_size' ? clone(def) : initialValue(engine, cid, components, ctx.itemId));
		if (depth > 4) return;
		for (const r of REQUIREMENTS[cid] ?? []) {
			if (!r.auto) continue;
			for (const need of unmetOrUnknown(new Effective(engine, { ...ctx, components }), cid, r)) {
				notes.push(`${cid} → ${need} 자동 추가: ${r.why}`);
				add(need, depth + 1);
			}
		}
		if (cid === 'max_damage') {
			const x = new Effective(engine, { ...ctx, components });
			const size = num(x.get('max_stack_size'));
			if (size !== undefined ? size > 1 : !x.explicit('max_stack_size') && ctx.itemId === undefined) {
				put('max_stack_size', 1);
				notes.push('max_damage → max_stack_size를 1로 설정: 내구도가 있는 아이템은 겹칠 수 없습니다');
			}
		}
	};
	if (!ctx.predicate) add(id, 0);
	else put(id, initialValue(engine, id, components, ctx.itemId));
	return { ops, notes };
}
function unmetOrUnknown(e: Effective, id: string, r: Requirement): string[] {
	if (!requirementActive(e.engine, r)) return [];
	if (e.defaults) return unmet(e, id, r);
	return r.needs.filter((n) => !e.explicit(n));
}

/** Validates a whole components map: schema + cross component rules. Paths are relative to the map. */
export function validateComponents(engine: Engine, ctx: Context, depth = 0): Issue[] {
	const out: Issue[] = [];
	const { components } = ctx;
	const e = new Effective(engine, ctx);
	const available = new Set(engine.data.components());
	const seen = new Map<string, string>();

	for (const key of Object.keys(components)) {
		const removal = key.startsWith('!');
		const id = short(removal ? key.slice(1) : key);
		const path = [key];
		const remove: Fix = { title: `"${key}" 제거`, ops: [{ path }] };
		if (removal && ctx.predicate) { out.push({ path, severity: 'error', code: 'removal', onKey: true, message: '아이템 조건에서는 컴포넌트 제거(!)를 사용할 수 없습니다', fixes: [remove] }); continue; }
		if (seen.has(id)) out.push({ path, severity: 'error', code: 'duplicate', onKey: true, message: `컴포넌트 "${id}" 이(가) 중복되었습니다 ("${seen.get(id)}")`, fixes: [remove] });
		seen.set(id, key);
		if (key.includes('$(')) continue;

		if (TRANSIENT.has(id)) {
			out.push({ path, severity: 'error', code: 'transient', onKey: true, message: `"${id}" 은(는) 게임 내부 전용이라 데이터 팩에서 사용할 수 없습니다`, fixes: [remove] });
			continue;
		}
		if (!available.has(id)) {
			const fixes: Fix[] = [];
			const v = engine.data.componentVersions(id);
			const ren = RENAMED[id];
			if (ren && available.has(ren.to) && !e.explicit(ren.to)) {
				const value = removal ? undefined : ren.value ? ren.value(components[key]) : undefined;
				if (value !== undefined) fixes.push({ title: `"${ren.to}"(으)로 변환`, preferred: true, ops: [{ path }, { path: [full(ren.to)], value }] });
			}
			if (!v) for (const c of closest(id, [...available])) fixes.push({ title: `"${c}"(으)로 변경`, ops: [{ path }, { path: [(removal ? '!' : '') + (key.includes(':') ? full(c) : c)], value: components[key] }] });
			fixes.push(remove);
			const hint = ren && available.has(ren.to) ? ` → "${ren.to}" 을(를) 사용하세요` : '';
			out.push({
				path, severity: 'error', code: 'unavailable', onKey: true, fixes,
				message: v ? `"${id}" 은(는) ${engine.data.version}에서 사용할 수 없습니다 (${v.since === v.last ? v.since : `${v.since} ~ ${v.last}`})${hint}` : `알 수 없는 컴포넌트 "${key}"`,
			});
			continue;
		}
		if (removal) {
			const val = components[key];
			if (isObj(val) ? Object.keys(val).length : val !== null && depth === 0 && !isObj(val)) out.push({ path, severity: 'warning', code: 'removal', message: '제거(!)의 값은 빈 객체 {} 여야 합니다', fixes: [{ title: '{}로 변경', ops: [{ path, value: {} }] }] });
			if (e.defaults && !(id in e.defaults)) out.push({ path, severity: 'info', code: 'removal', onKey: true, message: `${short(ctx.itemId!)}에는 기본 "${id}" 컴포넌트가 없어 제거할 필요가 없습니다`, fixes: [remove] });
			continue;
		}
		const ref = engine.component(id, components, ctx.itemId)!;
		out.push(...engine.validate(ref, components[key], path));
		if (!ctx.predicate) out.push(...nested(engine, key, components[key], depth));
	}
	if (!ctx.predicate) out.push(...crossRules(engine, e));
	return out;
}

/** Applies preferred fixes until none is left. */
export function fixAll(engine: Engine, ctx: Context): Obj {
	let components = ctx.components;
	for (let i = 0; i < 50; i++) {
		const fix = validateComponents(engine, { ...ctx, components }).filter((x) => x.severity !== 'info').flatMap((x) => x.fixes ?? []).find((f) => f.preferred);
		if (!fix) break;
		components = fix.ops.reduce((c, op) => set(c, op.path, op.value) as Obj, components);
	}
	return components;
}

/** Cross component rules for item stacks stored inside of components (containers, remainders …). */
function nested(engine: Engine, key: string, value: Val, depth: number): Issue[] {
	if (depth > 4) return [];
	const out: Issue[] = [];
	const visit = (v: Val, path: Path) => {
		const list = items(v);
		if (list) return list.forEach((x, i) => visit(x, [...path, i]));
		if (!isObj(v)) return;
		const id = v.id;
		if (typeof id === 'string' && isObj(v.components) && engine.data.registry('item')?.has(short(id)))
			out.push(...validateComponents(engine, { components: v.components, itemId: id, count: num(v.count) }, depth + 1)
				.filter((i) => !SCHEMA_CODES.has(i.code))
				.map((i) => ({ ...i, path: [...path, 'components', ...i.path], fixes: i.fixes?.map((f) => ({ ...f, ops: f.ops.map((o) => ({ ...o, path: [...path, 'components', ...o.path] })) })) })));
		for (const k of Object.keys(v)) if (k !== 'components' || typeof id !== 'string') visit(v[k], [...path, k]);
	};
	if (short(key) !== 'custom_data') visit(value, [key]);
	return out;
}
/** Already reported by the outer schema validation */
const SCHEMA_CODES = new Set(['type', 'missing', 'range', 'integer', 'enum', 'length', 'id', 'registry', 'key', 'unknown', 'literal', 'deprecated', 'color', 'text', 'nbt', 'uuid', 'divisible']);

function crossRules(engine: Engine, e: Effective): Issue[] {
	const out: Issue[] = [];
	const { components, itemId } = e.ctx;
	const keyOf = (id: string) => Object.keys(components).find((k) => !k.startsWith('!') && short(k) === id)!;
	const item = itemId && e.defaults ? short(itemId) : undefined;
	const addFix = (id: string): Fix => {
		const a = additionOps(engine, e.ctx, id);
		const extra = a.ops.filter((o) => o.value !== undefined).map((o) => String(o.path[0])).filter((k) => short(k) !== id);
		return { title: `"${id}" 추가${extra.length ? ` (+ ${extra.map(short).join(', ')})` : ''}`, preferred: true, ops: a.ops };
	};
	const here = (id: string) => ({ path: [keyOf(id)] as Path, onKey: true });

	for (const [id, reqs] of Object.entries(REQUIREMENTS)) {
		if (!e.explicit(id) || !engine.componentDispatch(id)) continue;
		for (const r of reqs) {
			const m = unmet(e, id, r);
			if (m.length) out.push({ ...here(id), severity: e.defaults ? r.level : 'info', code: 'requires', message: `${e.defaults ? '' : '(기본 아이템에 없다면) '}"${id}" 에는 "${r.any ? r.needs.filter((n) => engine.componentDispatch(n)).join('" 또는 "') : m.join('", "')}" 이(가) 필요합니다: ${r.why}`, fixes: m.map(addFix) });
		}
	}

	// Damageable items cannot stack
	const maxDamage = num(e.get('max_damage')), stack = num(e.get('max_stack_size'));
	if (maxDamage !== undefined && stack !== undefined && stack > 1 && (e.explicit('max_damage') || e.explicit('max_stack_size'))) {
		const k = e.explicit('max_damage') ? 'max_damage' : 'max_stack_size';
		const fixes: Fix[] = [{ title: 'max_stack_size를 1로 설정', preferred: true, ops: [{ path: [keyFor(components, 'max_stack_size')], value: 1 }] }];
		if (e.explicit('max_damage')) fixes.push({ title: 'max_damage 제거', ops: [{ path: [keyOf('max_damage')] }] });
		else fixes.push({ title: '내구도(max_damage) 제거', ops: [{ path: ['!minecraft:max_damage'], value: {} }] });
		out.push({ ...here(k), severity: 'error', code: 'conflict', message: `내구도(max_damage)가 있는 아이템은 겹칠 수 없습니다: 현재 max_stack_size = ${stack}${e.explicit('max_stack_size') ? '' : ' (아이템 기본값)'}`, fixes });
	}
	const damage = num(e.get('damage'));
	if (e.explicit('damage') && maxDamage !== undefined && damage !== undefined && damage > maxDamage)
		out.push({ path: [keyOf('damage')], severity: 'warning', code: 'damage', message: `damage(${damage})가 max_damage(${maxDamage})보다 큽니다`, fixes: [{ title: `${maxDamage}(으)로 변경`, ops: [{ path: [keyOf('damage')], value: maxDamage }] }] });
	if (e.ctx.count !== undefined && stack !== undefined && e.ctx.count > stack && e.explicit('max_stack_size'))
		out.push({ path: [keyOf('max_stack_size')], severity: 'error', code: 'count', message: `개수(${e.ctx.count})가 max_stack_size(${stack})보다 많습니다` });

	// Stacks inside containers must respect their own maximum
	for (const id of ['container', 'bundle_contents', 'charged_projectiles']) {
		if (!e.explicit(id)) continue;
		const key = keyOf(id);
		const slots = new Set<number>();
		items(components[key])?.forEach((entry, i) => {
			const path: Path = id === 'container' ? [key, i, 'item'] : [key, i];
			const stackVal = get(components[key], path.slice(1));
			const iid = get(stackVal, ['id']), count = num(get(stackVal, ['count']));
			if (typeof iid === 'string' && count !== undefined) {
				const inner = get(stackVal, ['components']);
				const max = num(new Effective(engine, { components: isObj(inner) ? inner : {}, itemId: iid }).get('max_stack_size'));
				if (max !== undefined && count > max) out.push({ path: [...path, 'count'], severity: 'error', code: 'count', message: `${short(iid)}의 최대 개수는 ${max}개입니다`, fixes: [{ title: `${max}(으)로 변경`, ops: [{ path: [...path, 'count'], value: max }] }] });
			}
			const slot = num(get(entry, ['slot']));
			if (id === 'container' && slot !== undefined) {
				if (slots.has(slot)) out.push({ path: [key, i, 'slot'], severity: 'warning', code: 'slot', message: `슬롯 ${slot}이(가) 중복되었습니다 (앞의 아이템을 덮어씁니다)` });
				slots.add(slot);
			}
		});
	}

	if (e.explicit('kinetic_weapon') && isObj(components[keyOf('kinetic_weapon')])) {
		const k = keyOf('kinetic_weapon');
		const v = components[k] as Obj;
		if (!['damage_conditions', 'knockback_conditions', 'dismount_conditions'].some((c) => c in v))
			out.push({ ...here('kinetic_weapon'), severity: 'warning', code: 'requires', message: '조건(damage/knockback/dismount_conditions)이 하나도 없으면 아무 효과가 없습니다', fixes: [{ title: 'damage_conditions 추가', preferred: true, ops: [{ path: [k, 'damage_conditions'], value: { max_duration_ticks: 200 } }] }] });
	}
	if (e.explicit('profile')) {
		const k = keyOf('profile');
		const v = components[k];
		if (isObj(v) && !Object.keys(v).length) out.push({ ...here('profile'), severity: 'info', code: 'requires', message: '플레이어를 표시하려면 name, id, properties 중 하나가 필요합니다', fixes: [{ title: 'name 추가', preferred: true, ops: [{ path: [k, 'name'], value: 'Steve' }] }] });
	}
	if (e.explicit('tool')) {
		const k = keyOf('tool');
		items(get(components[k], ['rules']))?.forEach((r, i) => {
			if (isObj(r) && !('speed' in r) && !('correct_for_drops' in r)) out.push({ path: [k, 'rules', i], severity: 'warning', code: 'requires', message: 'speed 또는 correct_for_drops 중 하나는 있어야 규칙이 의미가 있습니다', fixes: [{ title: 'speed 추가', preferred: true, ops: [{ path: [k, 'rules', i, 'speed'], value: 6 }] }] });
		});
	}

	// Replaced defaults
	const defMods = items(e.defaults?.attribute_modifiers) ?? items(get(e.defaults?.attribute_modifiers, ['modifiers']));
	if (e.explicit('attribute_modifiers') && defMods?.length) {
		const k = keyOf('attribute_modifiers');
		const cur = items(components[k]) ?? items(get(components[k], ['modifiers']));
		const ident = (m: Val) => JSON.stringify([get(m, ['type']), get(m, ['id']) ?? get(m, ['uuid'])]).replace(/minecraft:/g, '');
		const lost = cur ? defMods.filter((d) => !cur.some((c) => ident(c) === ident(d))) : [];
		if (cur && lost.length) {
			const path: Path = Array.isArray(components[k]) ? [k] : [k, 'modifiers'];
			out.push({ ...here('attribute_modifiers'), severity: 'info', code: 'replaces', message: `${item}의 기본 속성 ${lost.length}개(${lost.map((l) => short(String(get(l, ['type'])))).join(', ')})가 사라집니다`, fixes: [{ title: '기본 속성도 유지', ops: [{ path, value: [...clone(lost), ...cur] }] }] });
		}
	}

	// Hard coded item behaviour
	if (item) {
		for (const key of Object.keys(components)) {
			if (key.startsWith('!')) continue;
			const id = short(key);
			if (!suitsItem(engine, id, item)) out.push({ path: [key], onKey: true, severity: 'info', code: 'affinity', message: `"${id}" 은(는) ${item} 아이템에서는 효과가 없을 수 있습니다` });
		}
	}
	return out;
}

/** Whether a component is expected to do something on an item. */
export function suitsItem(engine: Engine, id: string, item: string): boolean {
	item = short(item);
	const def = engine.data.defaults(item);
	if (!def || id in def) return true;
	const r = ITEM_AFFINITY[id];
	if (r) return r.test(item);
	if (BLOCK_ONLY.has(id)) return !!engine.data.registry('block')?.has(item) || ['redstone', 'string', 'wheat_seeds'].includes(item);
	if (id.includes('/')) {
		const mob = id.split('/')[0];
		return item.endsWith('_spawn_egg') || item.includes(mob) || (mob === 'axolotl' && item.includes('bucket')) || item === mob;
	}
	return true;
}

export { COMPONENT };
