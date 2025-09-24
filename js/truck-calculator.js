// 货车类
class Truck {
	constructor(type, effectiveLength, effectiveWidth, effectiveHeight, maxWeight) {
		this.type = type;
		// 有效尺寸已预留间隙，不额外调整
		this.effectiveDimension = {
			length: this.parseDimension(effectiveLength),
			width: this.parseDimension(effectiveWidth),
			height: this.parseDimension(effectiveHeight)
		};
		this.maxWeight = this.parseMaxWeight(maxWeight);
		// 计算货车容积(m³)
		this.volume = (this.effectiveDimension.length * this.effectiveDimension.width * this.effectiveDimension
			.height) / 1000000;
		// 计算底面积(m²)，用于不可堆叠情况的优先排序
		this.baseArea = (this.effectiveDimension.length * this.effectiveDimension.width) / 10000; // 转换为平方米
	}

	// 解析尺寸（处理范围值）
	parseDimension(dim) {
		if (typeof dim === 'string' && dim.includes('-')) {
			const parts = dim.split('-').map(Number);
			return Math.max(...parts); // 取最大值
		}
		return parseFloat(dim);
	}

	// 解析最大载重
	parseMaxWeight(weightStr) {
		if (weightStr === '无限重' || weightStr === '-' || weightStr === '∞') {
			return {
				min: 0,
				max: 30000,
				display: '无限重'
			};
		}

		if (typeof weightStr === 'string' && weightStr.includes('-')) {
			const parts = weightStr.split('-').map(Number);
			return {
				min: parts[0],
				max: parts[1],
				display: weightStr
			};
		}

		if (typeof weightStr === 'string' && weightStr.includes('左右')) {
			const value = parseFloat(weightStr);
			return {
				min: value * 0.9,
				max: value * 1.1,
				display: weightStr
			};
		}

		const value = parseFloat(weightStr);
		return {
			min: value,
			max: value,
			display: `${value} KG`
		};
	}

	// 检查所有货物是否能装入（尺寸+重量），并返回装箱效率
	canLoadCargos(cargos, stackable) {
		// 计算货物总重量
		const totalWeight = cargos.reduce((sum, cargo) => sum + (cargo.weight * cargo.quantity), 0);
		let debugInfo = [];
		debugInfo.push(`总重量: ${totalWeight}KG，货车最大载重: ${this.maxWeight.display}`);

		// 检查总重量是否超标
		if (totalWeight > this.maxWeight.max) {
			return {
				canLoad: false,
				reason: `货物总重量 ${totalWeight}KG 超过最大载重 ${this.maxWeight.display}`,
				efficiency: 0,
				debugInfo: debugInfo.join('\n'),
				visualizationData: null
			};
		}

		// 检查每种货物的单个尺寸是否能放入货车（高度必须符合）
		for (const cargo of cargos) {
			// 货物高度必须小于等于货车高度
			if (cargo.height > this.effectiveDimension.height) {
				debugInfo.push(`货物高度 ${cargo.height}cm 超过货车高度 ${this.effectiveDimension.height}cm`);
				return {
					canLoad: false,
					reason: `货物高度 ${cargo.height}cm 超过货车高度 ${this.effectiveDimension.height}cm`,
					efficiency: 0,
					debugInfo: debugInfo.join('\n'),
					visualizationData: null
				};
			}

			// 检查水平方向尺寸（长和宽）是否能放入货车（允许长和宽互换）
			const cargoHorizontalDims = [cargo.length, cargo.width].sort((a, b) => b - a);
			const truckHorizontalDims = [
				this.effectiveDimension.length,
				this.effectiveDimension.width
			].sort((a, b) => b - a);

			if (cargoHorizontalDims[0] > truckHorizontalDims[0] || cargoHorizontalDims[1] > truckHorizontalDims[
					1]) {
				debugInfo.push(
					`货物水平尺寸 ${cargo.length}×${cargo.width}cm 无法放入货车 ${this.effectiveDimension.length}×${this.effectiveDimension.width}cm`
				);
				return {
					canLoad: false,
					reason: `货物水平尺寸 ${cargo.length}×${cargo.width}cm 无法放入货车（无论如何摆放）`,
					efficiency: 0,
					debugInfo: debugInfo.join('\n'),
					visualizationData: null
				};
			}
		}

		if (stackable) {
			// 可堆叠情况：按批量货物分层逻辑计算
			const result = this.calculateStackableEfficiency(cargos);
			result.debugInfo = [...debugInfo, ...result.debugInfo].join('\n');
			return result;
		} else {
			// 不可堆叠情况，仅使用Guillotine算法
			const result = this.calculateNonStackableEfficiency(cargos);
			result.debugInfo = [...debugInfo, ...result.debugInfo].join('\n');
			return result;
		}
	}

	// 合并同类型货物（尺寸相同）
	groupSameCargos(cargos) {
		const groups = [];
		cargos.forEach(cargo => {
			// 创建唯一标识：包含高度，确保不会合并不同高度的货物
			const sortedDims = [cargo.length, cargo.width].sort((a, b) => a - b);
			const key = `${sortedDims.join(',')},${cargo.height}`;

			// 查找是否已有相同尺寸的货物组
			const existingGroup = groups.find(g => g.key === key);

			if (existingGroup) {
				// 合并数量
				existingGroup.quantity += cargo.quantity;
				existingGroup.totalWeight += cargo.weight * cargo.quantity;
			} else {
				// 创建新组
				groups.push({
					key,
					length: cargo.length,
					width: cargo.width,
					height: cargo.height,
					weight: cargo.weight,
					quantity: cargo.quantity,
					totalWeight: cargo.weight * cargo.quantity
				});
			}
		});
		return groups;
	}

	// 计算单层可容纳的最大货物数量（支持长宽互换）
	calculateMaxItemsPerLayer(cargo, truckLength, truckWidth) {
		// 尝试两种摆放方向：原始方向和长宽互换
		const orientations = [{
				cl: cargo.length,
				cw: cargo.width
			}, // 原始方向
			{
				cl: cargo.width,
				cw: cargo.length
			} // 互换方向
		];

		let maxItems = 0;

		// 检查每种方向
		orientations.forEach(orient => {
			// 沿货车长度方向可放的数量
			const itemsAlongLength = Math.floor(truckLength / orient.cl);
			// 沿货车宽度方向可放的排数
			const rowsAlongWidth = Math.floor(truckWidth / orient.cw);
			// 该方向下的总容量
			const total = itemsAlongLength * rowsAlongWidth;

			if (total > maxItems) {
				maxItems = total;
			}
		});

		return maxItems;
	}

	// 可堆叠计算逻辑
	calculateStackableEfficiency(cargos) {
		const {
			length: truckL,
			width: truckW,
			height: truckH
		} = this.effectiveDimension;
		let totalVolume = 0;
		let totalWeight = 0;
		let groupDetails = [];
		let debugInfo = [];
		debugInfo.push(`货车尺寸: ${truckL}×${truckW}×${truckH}cm，容积: ${this.volume.toFixed(2)}m³`);

		// 1. 合并同类型货物（按尺寸分组）
		const cargoGroups = this.groupSameCargos(cargos);
		debugInfo.push(`货物分组: ${cargoGroups.length}组`);

		// 2. 逐个处理每组货物的堆叠需求
		for (const group of cargoGroups) {
			const {
				length: cargoL,
				width: cargoW,
				height: cargoH,
				quantity: totalQty,
				weight: cargoWeight
			} = group;
			const groupVolume = (cargoL * cargoW * cargoH * totalQty) / 1000000; // 转换为m³
			totalVolume += groupVolume;
			totalWeight += cargoWeight * totalQty;
			debugInfo.push(`货物 ${cargoL}×${cargoW}×${cargoH}cm ×${totalQty}件: 体积${groupVolume.toFixed(2)}m³`);

			// 2.1 计算最大堆叠层数（按货物高度沿货车高度方向）
			const maxLayers = Math.floor(truckH / cargoH); // 向下取整，不超高度
			if (maxLayers === 0) {
				debugInfo.push(`货物高度 ${cargoH}cm 超过货车高度 ${truckH}cm`);
				return {
					canLoad: false,
					reason: `货物高度 ${cargoH}cm 超过货车高度 ${truckH}cm，无法堆叠`,
					efficiency: 0,
					debugInfo: debugInfo,
					visualizationData: null
				};
			}

			// 2.2 计算每层至少需要放的货物数量（向上取整，确保装完所有）
			const itemsPerLayer = Math.ceil(totalQty / maxLayers);

			// 2.3 计算单层最大可容纳数量（支持长宽互换、多排多列）
			const maxPerLayer = this.calculateMaxItemsPerLayer({
					length: cargoL,
					width: cargoW
				},
				truckL,
				truckW
			);
			debugInfo.push(`堆叠层数: ${maxLayers}，每层需放${itemsPerLayer}件，单层最大容量${maxPerLayer}件`);

			// 2.4 验证是否能容纳
			if (maxPerLayer < itemsPerLayer) {
				return {
					canLoad: false,
					reason: `货物 ${cargoL}×${cargoW}×${cargoH}cm 单层最多放 ${maxPerLayer} 件，无法满足每层至少 ${itemsPerLayer} 件的需求`,
					efficiency: 0,
					debugInfo: debugInfo,
					visualizationData: null
				};
			}

			// 记录该组货物的堆叠详情
			groupDetails.push({
				desc: `${cargoL}×${cargoW}×${cargoH}cm`,
				quantity: totalQty,
				layers: maxLayers,
				perLayer: itemsPerLayer,
				maxPerLayer: maxPerLayer
			});
		}

		// 检查货物总体积是否超过货车容积
		if (totalVolume > this.volume) {
			debugInfo.push(`总体积 ${totalVolume.toFixed(2)}m³ 超过货车容积 ${this.volume.toFixed(2)}m³`);
			return {
				canLoad: false,
				reason: `货物总体积 ${totalVolume.toFixed(2)}m³ 超过货车容积 ${this.volume.toFixed(2)}m³，无法装载`,
				efficiency: 0,
				debugInfo: debugInfo,
				visualizationData: null
			};
		}

		// 计算总体积和效率（不超过100%）
		const efficiency = Math.min(totalVolume / this.volume, 1);
		debugInfo.push(`总容积效率: ${(efficiency*100).toFixed(1)}%`);

		// 生成详细说明
		let details = groupDetails.map(g =>
			`${g.quantity}件${g.desc}：分${g.layers}层，每层${g.perLayer}件（单层最多放${g.maxPerLayer}件）`
		).join('；');

		return {
			canLoad: true,
			reason: `总重量${totalWeight}KG，总体积 ${totalVolume.toFixed(2)}m³，货车容积 ${this.volume.toFixed(2)}m³，装箱效率: ${(efficiency*100).toFixed(1)}%`,
			efficiency: efficiency,
			debugInfo: debugInfo,
			visualizationData: null
		};
	}

	// 不可堆叠计算逻辑 - 仅使用Guillotine算法
	calculateNonStackableEfficiency(cargos) {
		const truckLength = this.effectiveDimension.length;
		const truckWidth = this.effectiveDimension.width;
		const truckHeight = this.effectiveDimension.height;
		const truckArea = truckLength * truckWidth;
		const debugInfo = [];

		debugInfo.push(`货车底面尺寸: ${truckLength}×${truckWidth}cm，面积: ${(truckArea/10000).toFixed(2)}m²`);
		debugInfo.push(`货车高度: ${truckHeight}cm`);
		debugInfo.push(`使用Guillotine算法进行不可堆叠货物布局计算`);

		// 步骤1：处理货物尺寸，严格使用输入的高度
		const processedCargos = [];
		for (const cargo of cargos) {
			// 不改变高度，保持用户输入的高度值
			const cargoHeight = cargo.height;
			const cargoL = cargo.length;
			const cargoW = cargo.width;

			// 检查高度是否超过货车高度
			if (cargoHeight > truckHeight) {
				debugInfo.push(`货物 ${cargoL}×${cargoW}×${cargoHeight}cm 高度超过货车高度`);
				return {
					canLoad: false,
					reason: `货物高度 ${cargoHeight}cm 超过货车高度 ${truckHeight}cm，无法立放`,
					efficiency: 0,
					debugInfo: debugInfo,
					visualizationData: null
				};
			}

			// 计算货物水平投影面积（只计算长×宽）
			const cargoArea = cargoL * cargoW;
			const totalCargoArea = cargoArea * cargo.quantity;
			processedCargos.push({
				...cargo,
				optimizedL: cargoL,
				optimizedW: cargoW,
				optimizedArea: cargoArea,
				totalArea: totalCargoArea,
				groupId: cargo.id
			});

			debugInfo.push(
				`货物 ${cargoL}×${cargoW}×${cargoHeight}cm ×${cargo.quantity}件: 单面积${cargoArea}cm²，总面积${totalCargoArea}cm²`
			);
		}

		// 步骤2：计算总水平投影面积
		let totalArea = processedCargos.reduce((sum, cargo) => sum + cargo.totalArea, 0);
		debugInfo.push(`货物总水平投影面积: ${totalArea}cm² (${(totalArea/10000).toFixed(2)}m²)`);
		debugInfo.push(`面积比例: ${(totalArea / truckArea * 100).toFixed(1)}%`);

		// 放宽面积检查标准 - 允许轻微超过（考虑形状互补）
		const areaThreshold = 1.05; // 105%
		if (totalArea > truckArea * areaThreshold) {
			debugInfo.push(`总面积超过货车面积${(areaThreshold*100)}%，无法装载`);
			return {
				canLoad: false,
				reason: `货物总水平投影面积 ${(totalArea/10000).toFixed(2)}m² 超过货车底面积 ${(truckArea/10000).toFixed(2)}m² 达${(areaThreshold*100)}%以上，物理上无法在同一平面无重叠放置`,
				efficiency: 0,
				debugInfo: debugInfo,
				visualizationData: null
			};
		}

		// 步骤3：检查单个货物水平尺寸是否超过货车长宽（允许长和宽互换）
		for (const cargo of processedCargos) {
			// 尝试两种方向
			const fitsOrientation1 = cargo.optimizedL <= truckLength && cargo.optimizedW <= truckWidth;
			const fitsOrientation2 = cargo.optimizedL <= truckWidth && cargo.optimizedW <= truckLength;

			if (!fitsOrientation1 && !fitsOrientation2) {
				debugInfo.push(
					`货物水平尺寸 ${cargo.optimizedL}×${cargo.optimizedW}cm 无法放入货车 ${truckLength}×${truckWidth}cm`);
				return {
					canLoad: false,
					reason: `货物水平尺寸 ${cargo.optimizedL}×${cargo.optimizedW}cm 无法放入货车（无论如何摆放）`,
					efficiency: 0,
					debugInfo: debugInfo,
					visualizationData: null
				};
			}
		}

		// 步骤4：处理大量货物的优化逻辑
		for (const cargo of processedCargos) {
			// 计算该类货物最多能放多少个
			const maxPossible = this.calculateMaxItemsPerLayer({
					length: cargo.optimizedL,
					width: cargo.optimizedW
				},
				truckLength,
				truckWidth
			);

			if (cargo.quantity > maxPossible) {
				debugInfo.push(
					`货物 ${cargo.optimizedL}×${cargo.optimizedW}cm 数量${cargo.quantity}超过最大可容纳数量${maxPossible}`
				);
				return {
					canLoad: false,
					reason: `货物 ${cargo.optimizedL}×${cargo.optimizedW}cm 数量过多（${cargo.quantity}件），同一平面最多只能放置${maxPossible}件`,
					efficiency: 0,
					debugInfo: debugInfo,
					visualizationData: null
				};
			}
		}

		// 步骤5：生成所有需要放置的货物（按数量扩展）
		const itemsToPlace = [];
		processedCargos.forEach(cargo => {
			for (let i = 0; i < cargo.quantity; i++) {
				itemsToPlace.push({
					length: cargo.optimizedL,
					width: cargo.optimizedW,
					area: cargo.optimizedArea,
					groupId: cargo.groupId,
					index: i,
					original: cargo
				});
			}
		});
		debugInfo.push(`需放置的货物总数: ${itemsToPlace.length}件`);

		// 仅使用Guillotine算法进行布局计算
		const placements = this.packByGuillotine([...itemsToPlace], truckLength, truckWidth);
		let maxPlaced = placements.filter(p => p.placed).length;
		debugInfo.push(`Guillotine算法放置成功: ${maxPlaced}/${itemsToPlace.length}`);

		// 多层级局部调整机制 - 对未完全放置的情况进行多轮优化
		if (maxPlaced < itemsToPlace.length && maxPlaced > 0) {
			let improved = true;
			let iteration = 0;
			const maxIterations = 5; // 最多尝试5轮调整

			while (improved && iteration < maxIterations) {
				iteration++;
				improved = false;

				debugInfo.push(`局部调整迭代 ${iteration}...`);
				// 提取已放置和未放置的货物
				const placedItems = placements.filter(p => p.placed).map(p => p);
				const unplacedItems = placements.filter(p => !p.placed).map(p => p.item);

				// 尝试重新排列未放置的货物
				const adjustedPlacements = this.adjustUnplacedItems(placedItems, unplacedItems, truckLength,
					truckWidth);
				const adjustedCount = placedItems.length + adjustedPlacements.filter(p => p.placed).length;

				if (adjustedCount > maxPlaced) {
					maxPlaced = adjustedCount;
					// 合并已放置和新放置的货物
					placements.length = 0;
					placements.push(...placedItems, ...adjustedPlacements);
					debugInfo.push(`局部调整后成功放置: ${maxPlaced}/${itemsToPlace.length}`);
					improved = true;
				}
			}
		}

		// 检查是否所有货物都已放置
		if (maxPlaced < itemsToPlace.length) {
			debugInfo.push(`无法放置所有货物，成功放置${maxPlaced}/${itemsToPlace.length}`);
			return {
				canLoad: false,
				reason: `无法在货车底面 ${truckLength}×${truckWidth}cm 内无重叠摆放所有货物 (${maxPlaced}/${itemsToPlace.length} 件成功放置)`,
				efficiency: 0,
				debugInfo: debugInfo,
				visualizationData: null
			};
		}

		// 计算装箱效率
		const efficiency = Math.min(totalArea / truckArea, 1);
		debugInfo.push(`装箱效率: ${(efficiency*100).toFixed(1)}%`);

		return {
			canLoad: true,
			reason: `所有货物可以装载在货车中，总水平投影面积 ${(totalArea/10000).toFixed(2)}m²，货车底面积 ${(truckArea/10000).toFixed(2)}m²，装箱效率: ${(efficiency*100).toFixed(1)}%，使用Guillotine算法`,
			efficiency: efficiency,
			debugInfo: debugInfo,
			visualizationData: null
		};
	}

	// Guillotine算法 - 不可堆叠货物的唯一布局算法
	packByGuillotine(items, containerWidth, containerHeight) {
		// 按面积从大到小排序
		const sortedItems = [...items].sort((a, b) => b.area - a.area);
		const placements = [];

		// 初始化可用矩形列表
		let freeRects = [{
			x: 0,
			y: 0,
			width: containerWidth,
			height: containerHeight
		}];

		// 逐个放置物品
		for (const item of sortedItems) {
			let placed = false;

			// 尝试两种方向
			for (let rotated = 0; rotated < 2; rotated++) {
				const w = rotated ? item.width : item.length;
				const h = rotated ? item.length : item.width;

				// 寻找能容纳物品的最佳矩形
				let bestRectIndex = -1;
				let bestScore = Infinity;

				for (let i = 0; i < freeRects.length; i++) {
					const rect = freeRects[i];

					if (w <= rect.width && h <= rect.height) {
						// 使用最佳面积拟合启发式算法
						const waste = (rect.width * rect.height) - (w * h);
						// 优先选择浪费空间小的矩形
						if (waste < bestScore) {
							bestScore = waste;
							bestRectIndex = i;
						}
					}
				}

				// 如果找到合适的矩形
				if (bestRectIndex !== -1) {
					const rect = freeRects[bestRectIndex];

					// 放置物品
					placements.push({
						item,
						x: rect.x,
						y: rect.y,
						width: w,
						height: h,
						rotated: rotated === 1,
						placed: true
					});

					// 移除使用的矩形
					const usedRect = freeRects.splice(bestRectIndex, 1)[0];

					// 使用Guillotine切割法分割剩余空间
					// 优先沿较长边切割
					if (usedRect.width > usedRect.height) {
						// 垂直切割
						// 1. 左侧矩形
						if (w > 0) {
							freeRects.push({
								x: usedRect.x,
								y: usedRect.y,
								width: w,
								height: usedRect.height - h
							});
						}
						// 2. 右侧矩形
						if (usedRect.width - w > 0) {
							freeRects.push({
								x: usedRect.x + w,
								y: usedRect.y,
								width: usedRect.width - w,
								height: usedRect.height
							});
						}
					} else {
						// 水平切割
						// 1. 上方矩形
						if (usedRect.width - w > 0) {
							freeRects.push({
								x: usedRect.x + w,
								y: usedRect.y,
								width: usedRect.width - w,
								height: h
							});
						}
						// 2. 下方矩形
						if (usedRect.height - h > 0) {
							freeRects.push({
								x: usedRect.x,
								y: usedRect.y + h,
								width: usedRect.width,
								height: usedRect.height - h
							});
						}
					}

					// 过滤无效矩形
					freeRects = freeRects.filter(r => r.width > 0 && r.height > 0);

					placed = true;
					break;
				}
			}

			if (!placed) {
				placements.push({
					item,
					placed: false
				});
			}
		}

		return placements;
	}

	// 局部调整机制 - 优化未放置物品的摆放
	adjustUnplacedItems(placedItems, unplacedItems, containerWidth, containerHeight) {
		// 创建已放置物品的矩形列表
		let usedRectangles = placedItems.map(placement => ({
			x: placement.x,
			y: placement.y,
			width: placement.width,
			height: placement.height
		}));

		// 提取未放置物品并按面积从大到小排序
		const sortedUnplaced = [...unplacedItems].sort((a, b) => b.area - a.area);

		// 尝试放置未放置的物品
		const placements = [];
		for (const item of sortedUnplaced) {
			let placed = false;

			// 尝试两种方向
			for (let rotated = 0; rotated < 2; rotated++) {
				const w = rotated ? item.width : item.length;
				const h = rotated ? item.length : item.width;

				// 1. 先尝试填充空隙
				const gaps = this.findGaps(usedRectangles, containerWidth, containerHeight);
				// 按空隙大小排序，优先尝试大空隙
				const sortedGaps = [...gaps].sort((a, b) => (b.width * b.height) - (a.width * a.height));

				for (const gapArea of sortedGaps) {
					if (w <= gapArea.width && h <= gapArea.height) {
						// 尝试在空隙内的多个位置放置
						const positions = [{
								x: gapArea.x,
								y: gapArea.y
							}, // 左上角
							{
								x: gapArea.x + gapArea.width - w,
								y: gapArea.y
							}, // 右上角
							{
								x: gapArea.x,
								y: gapArea.y + gapArea.height - h
							}, // 左下角
							{
								x: gapArea.x + gapArea.width - w,
								y: gapArea.y + gapArea.height - h
							}, // 右下角
							{
								x: gapArea.x + (gapArea.width - w) / 2,
								y: gapArea.y + (gapArea.height - h) / 2
							} // 中心
						];

						for (const pos of positions) {
							const x = Math.round(pos.x);
							const y = Math.round(pos.y);

							if (this.isSpaceFree(x, y, w, h, usedRectangles, containerWidth, containerHeight,
									0)) {
								usedRectangles.push({
									x,
									y,
									width: w,
									height: h
								});
								placements.push({
									item,
									x,
									y,
									width: w,
									height: h,
									rotated: rotated === 1,
									placed: true
								});
								placed = true;
								break;
							}
						}
						if (placed) break;
					}
				}

				if (placed) break;

				// 2. 尝试移动已放置的小件物品，为当前物品腾出空间
				if (w * h > 100) { // 只对中等以上大小的物品尝试此操作
					const smallItems = placedItems.filter(p => {
						const area = p.width * p.height;
						return area < w * h * 0.3; // 只移动比当前物品小很多的物品
					});

					// 尝试移动每个小件物品
					for (const smallItem of smallItems) {
						// 保存小件物品的原始位置
						const originalX = smallItem.x;
						const originalY = smallItem.y;
						const originalW = smallItem.width;
						const originalH = smallItem.height;

						// 从已放置列表中移除
						const index = usedRectangles.findIndex(r =>
							r.x === originalX && r.y === originalY &&
							r.width === originalW && r.height === originalH
						);

						if (index === -1) continue;

						// 临时移除小件物品
						usedRectangles.splice(index, 1);

						// 尝试将当前物品放在小件物品原来的位置
						if (w <= originalW && h <= originalH) {
							if (this.isSpaceFree(originalX, originalY, w, h, usedRectangles, containerWidth,
									containerHeight, 0)) {
								// 放置当前物品
								usedRectangles.push({
									x: originalX,
									y: originalY,
									width: w,
									height: h
								});
								placements.push({
									item,
									x: originalX,
									y: originalY,
									width: w,
									height: h,
									rotated: rotated === 1,
									placed: true
								});

								// 尝试重新放置小件物品
								this.relocateSmallItem(smallItem, usedRectangles, containerWidth,
									containerHeight);

								placed = true;
								break;
							}
						}

						// 如果失败，将小件物品放回原位
						if (!placed) {
							usedRectangles.push({
								x: originalX,
								y: originalY,
								width: originalW,
								height: originalH
							});
						} else {
							break;
						}
					}
				}

				if (placed) break;

				// 3. 尝试放在边界位置
				for (let x = 0; x <= containerWidth - w; x += Math.max(1, Math.floor(w / 10))) {
					for (let y = 0; y <= containerHeight - h; y += Math.max(1, Math.floor(h / 10))) {
						if (this.isSpaceFree(x, y, w, h, usedRectangles, containerWidth, containerHeight, 0)) {
							usedRectangles.push({
								x,
								y,
								width: w,
								height: h
							});
							placements.push({
								item,
								x,
								y,
								width: w,
								height: h,
								rotated: rotated === 1,
								placed: true
							});
							placed = true;
							break;
						}
					}
					if (placed) break;
				}

				if (placed) break;
			}

			if (!placed) {
				placements.push({
					item,
					placed: false
				});
			}
		}

		return placements;
	}

	// 重新放置被移动的小件物品
	relocateSmallItem(item, usedRects, containerWidth, containerHeight) {
		// 尝试两种方向
		for (let rotated = 0; rotated < 2; rotated++) {
			const w = rotated ? item.width : item.length;
			const h = rotated ? item.length : item.width;

			// 先尝试填充空隙
			const gaps = this.findGaps(usedRects, containerWidth, containerHeight);
			for (const gapArea of gaps) {
				if (w <= gapArea.width && h <= gapArea.height) {
					// 尝试在空隙内放置
					if (this.isSpaceFree(gapArea.x, gapArea.y, w, h, usedRects, containerWidth, containerHeight,
							0)) {
						usedRects.push({
							x: gapArea.x,
							y: gapArea.y,
							width: w,
							height: h
						});
						return true;
					}
				}
			}

			// 尝试放在任意位置
			for (let x = 0; x <= containerWidth - w; x += 5) {
				for (let y = 0; y <= containerHeight - h; y += 5) {
					if (this.isSpaceFree(x, y, w, h, usedRects, containerWidth, containerHeight, 0)) {
						usedRects.push({
							x,
							y,
							width: w,
							height: h
						});
						return true;
					}
				}
			}
		}

		// 如果无法重新放置，就放回原位
		usedRects.push({
			x: item.x,
			y: item.y,
			width: item.width,
			height: item.height
		});
		return false;
	}

	// 空隙识别算法 - 识别可用空间
	findGaps(usedRectangles, containerWidth, containerHeight) {
		// 初始化为整个容器
		let gaps = [{
			x: 0,
			y: 0,
			width: containerWidth,
			height: containerHeight
		}];

		// 减去每个已放置的矩形
		usedRectangles.forEach(rect => {
			const newGaps = [];

			// 对每个现有空隙进行分割
			gaps.forEach(gap => {
				// 检查是否重叠
				if (rect.x >= gap.x + gap.width ||
					rect.x + rect.width <= gap.x ||
					rect.y >= gap.y + gap.height ||
					rect.y + rect.height <= gap.y) {
					// 不重叠，保留空隙
					newGaps.push(gap);
					return;
				}

				// 重叠，分割成最多4个新空隙

				// 上方空隙
				if (rect.y > gap.y) {
					newGaps.push({
						x: gap.x,
						y: gap.y,
						width: gap.width,
						height: rect.y - gap.y
					});
				}

				// 下方空隙
				if (rect.y + rect.height < gap.y + gap.height) {
					newGaps.push({
						x: gap.x,
						y: rect.y + rect.height,
						width: gap.width,
						height: (gap.y + gap.height) - (rect.y + rect.height)
					});
				}

				// 左侧空隙
				if (rect.x > gap.x) {
					newGaps.push({
						x: gap.x,
						y: Math.max(gap.y, rect.y),
						width: rect.x - gap.x,
						height: Math.min(gap.y + gap.height, rect.y + rect.height) - Math
							.max(gap.y, rect.y)
					});
				}

				// 右侧空隙
				if (rect.x + rect.width < gap.x + gap.width) {
					newGaps.push({
						x: rect.x + rect.width,
						y: Math.max(gap.y, rect.y),
						width: (gap.x + gap.width) - (rect.x + rect.width),
						height: Math.min(gap.y + gap.height, rect.y + rect.height) - Math
							.max(gap.y, rect.y)
					});
				}
			});

			// 更新空隙列表
			gaps = newGaps;
		});

		// 过滤过小的空隙，但保留可能适合小件物品的空间
		return gaps.filter(gap => {
			const area = gap.width * gap.height;
			return area > 1; // 只过滤掉极小的空隙
		});
	}

	// 检查指定区域是否空闲（不与已放置的矩形重叠）
	isSpaceFree(x, y, width, height, usedRectangles, containerWidth, containerHeight, gap) {
		// 确保在容器范围内
		if (x < 0 || y < 0 || x + width > containerWidth || y + height > containerHeight) {
			return false;
		}

		for (const rect of usedRectangles) {
			// 检查矩形是否重叠（无间隙，紧密接触是允许的）
			if (!(
					x + width <= rect.x ||
					x >= rect.x + rect.width ||
					y + height <= rect.y ||
					y >= rect.y + rect.height
				)) {
				return false;
			}
		}
		return true;
	}
}

// 货车数据
const trucks = [
	new Truck("中面", 250, 160, 110, 1000),
	new Truck("依维柯", 360, 160, 120, 1000),
	new Truck("3.8米", 380, 170, 170, 1000),
	new Truck("4.2米", 420, 190, 190, 4000),
	new Truck("4.2米", 420, 210, 200, 4000),
	new Truck("4.2米", 420, 230, 230, 4000),
	new Truck("4.2米", 420, 245, 240, 4000),
	new Truck("6.8米", 680, 240, 230, 9500),
	new Truck("7.7米", 770, "240-245", 250, 9500),
	new Truck("8.2米", 820, 245, 250, 9000),
	new Truck("9.6米", 960, 245, "260-265", 14000),
	new Truck("9.6米", 960, 245, "260-265", 18000),
	new Truck("12.5米", 1250, 235, 260, 22000),
	new Truck("13米", 1300, 240, 250, 33000),
	new Truck("13.7米", 1370, 300, 280, 31000),
	new Truck("15米", 1500, 300, 300, 30000),
	new Truck("16米", 1600, 270, 270, 30000),
	new Truck("17米", 1700, 270, 270, 30000)
];

// DOM元素
const cargoContainer = document.getElementById('cargo-container');
const addCargoBtn = document.getElementById('add-cargo');
const calculateBtn = document.getElementById('calculate');
const resultDiv = document.getElementById('result');
const bestTruckDiv = document.getElementById('best-truck');
const otherTrucksContainer = document.getElementById('other-trucks-container');
const errorDiv = document.getElementById('error');
const stackableCheckbox = document.getElementById('stackable');
const trucksTable = document.getElementById('trucks-table');
const batchInput = document.getElementById('batch-input');
const parseBatchBtn = document.getElementById('parse-batch');
const batchResult = document.getElementById('batch-result');
const loadingDiv = document.getElementById('loading');
const emptyCargoMessage = document.getElementById('empty-cargo-message');

// 初始化货车表格
function initTrucksTable() {
	trucks.forEach(truck => {
		const row = document.createElement('tr');
		row.className = 'border-b hover:bg-gray-50';
		row.innerHTML = `
        <td class="px-4 py-3 font-medium">${truck.type}</td>
        <td class="px-4 py-3">${truck.effectiveDimension.length}</td>
        <td class="px-4 py-3">${truck.effectiveDimension.width}</td>
        <td class="px-4 py-3">${truck.effectiveDimension.height}</td>
        <td class="px-4 py-3">${truck.maxWeight.display}</td>
        <td class="px-4 py-3 font-medium">${truck.volume.toFixed(2)}</td>
        <td class="px-4 py-3">${truck.baseArea.toFixed(2)}</td>
    `;
		trucksTable.appendChild(row);
	});
}

// 添加货物（增加唯一ID用于调试）
let cargoIdCounter = 0;

function addCargoItem(data = {}) {
	// 隐藏空货物消息
	emptyCargoMessage.classList.add('hidden');

	// 默认值
	const defaults = {
		length: '',
		width: '',
		height: '',
		weight: 1,
		quantity: 1,
		id: cargoIdCounter++
	};

	// 合并默认值和传入的数据
	const cargoData = {
		...defaults,
		...data
	};
	if (!cargoData.id) cargoData.id = cargoIdCounter++;

	const newCargo = document.createElement('div');
	newCargo.className = 'cargo-item grid grid-cols-1 md:grid-cols-6 gap-4 mb-4 pb-4 border-b slide-in';
	newCargo.innerHTML = `
    <div>
        <label class="block text-sm text-gray-600 mb-1">长度(cm)</label>
        <input type="number" class="cargo-length w-full border rounded px-3 py-2" min="0" placeholder="长度" value="${cargoData.length}">
    </div>
    <div>
        <label class="block text-sm text-gray-600 mb-1">宽度(cm)</label>
        <input type="number" class="cargo-width w-full border rounded px-3 py-2" min="0" placeholder="宽度" value="${cargoData.width}">
    </div>
    <div>
        <label class="block text-sm text-gray-600 mb-1">高度(cm)</label>
        <input type="number" class="cargo-height w-full border rounded px-3 py-2" min="0" placeholder="高度" value="${cargoData.height}">
    </div>
    <div>
        <label class="block text-sm text-gray-600 mb-1">单重(KG)</label>
        <input type="number" class="cargo-weight w-full border rounded px-3 py-2" min="0" step="0.1" placeholder="重量" value="${cargoData.weight}">
    </div>
    <div>
        <label class="block text-sm text-gray-600 mb-1">数量</label>
        <input type="number" class="cargo-quantity w-full border rounded px-3 py-2" min="1" placeholder="数量" value="${cargoData.quantity}">
    </div>
    <div class="flex items-end">
        <button type="button" class="remove-cargo-btn bg-red-500 text-white p-2 rounded hover:bg-red-600 ml-auto transition">
            <i class="fa fa-trash"></i>
        </button>
    </div>
`;

	cargoContainer.appendChild(newCargo);

	// 添加删除事件
	const removeBtn = newCargo.querySelector('.remove-cargo-btn');
	removeBtn.addEventListener('click', function() {
		newCargo.remove();
		// 如果没有货物了，显示空消息
		if (document.querySelectorAll('.cargo-item').length === 0) {
			emptyCargoMessage.classList.remove('hidden');
		}
	});
}

// 解析单个货物数据（支持3/4/5个数值）
function parseSingleCargo(cargoStr) {
	// 替换所有可能的分隔符（*、x、/，不区分大小写）
	const normalizedInput = cargoStr.replace(/[xX*\/]/g, '*');

	// 按*分割成数组
	const parts = normalizedInput.split('*').filter(part => part.trim() !== '');

	// 验证格式（支持3/4/5个数值）
	if (parts.length !== 3 && parts.length !== 4 && parts.length !== 5) {
		throw new Error(`格式错误，应为3/4/5个数值，实际为${parts.length}个: ${cargoStr}`);
	}

	// 转换为数字
	const numbers = parts.map(part => {
		const num = parseFloat(part);
		if (isNaN(num) || num <= 0) {
			throw new Error(`无效的数值: ${part}`);
		}
		return num;
	});

	// 解析数据
	let cargoData;
	if (parts.length === 3) {
		// 3个数值: 长*宽*高，数量和重量默认为1
		cargoData = {
			length: numbers[0],
			width: numbers[1],
			height: numbers[2],
			quantity: 1,
			weight: 1,
			id: cargoIdCounter++
		};
	} else if (parts.length === 4) {
		// 4个数值: 长*宽*高*数量，重量默认为1
		cargoData = {
			length: numbers[0],
			width: numbers[1],
			height: numbers[2],
			quantity: Math.round(numbers[3]), // 数量应为整数
			weight: 1,
			id: cargoIdCounter++
		};
	} else {
		// 5个数值: 长*宽*高*数量*重量
		cargoData = {
			length: numbers[0],
			width: numbers[1],
			height: numbers[2],
			quantity: Math.round(numbers[3]), // 数量应为整数
			weight: numbers[4],
			id: cargoIdCounter++
		};
	}

	// 确保数量至少为1
	cargoData.quantity = Math.max(1, cargoData.quantity);

	return cargoData;
}

// 解析批量输入的多个货物信息
function parseBatchInput() {
	const input = batchInput.value.trim();
	if (!input) {
		showBatchResult('请输入货物信息', 'red');
		return;
	}

	// 按空格或换行分割多个货物数据
	const cargoStrs = input.split(/\s+/).filter(str => str.trim() !== '');

	if (cargoStrs.length === 0) {
		showBatchResult('未找到有效的货物数据', 'red');
		return;
	}

	let successCount = 0;
	const errors = [];

	// 解析每个货物数据
	cargoStrs.forEach((cargoStr, index) => {
		try {
			const cargoData = parseSingleCargo(cargoStr);
			addCargoItem(cargoData);
			successCount++;
		} catch (e) {
			errors.push(`第${index + 1}个数据: ${e.message}`);
		}
	});

	// 显示解析结果
	if (successCount > 0) {
		batchInput.value = '';
		let message = `成功添加 ${successCount} 个货物`;
		if (errors.length > 0) {
			message += `，${errors.length} 个数据解析失败: ${errors.join('; ')}`;
		}
		showBatchResult(message, successCount === cargoStrs.length ? 'green' : 'orange');
	} else {
		showBatchResult(`所有数据解析失败: ${errors.join('; ')}`, 'red');
	}
}

// 显示批量操作结果
function showBatchResult(message, color) {
	batchResult.textContent = message;
	batchResult.className = `mt-2 text-sm ${
        color === 'green' ? 'text-green-600' : 
        color === 'red' ? 'text-red-600' : 'text-orange-600'
    } success-message`;

	// 3秒后自动隐藏
	setTimeout(() => {
		batchResult.className = 'hidden mt-2 text-sm';
	}, 3000);
}

// 可堆叠选项变化事件
stackableCheckbox.addEventListener('change', function() {
	// 无需策略选择，仅保留Guillotine算法
});

// 添加货物按钮事件
addCargoBtn.addEventListener('click', () => addCargoItem());

// 批量解析按钮事件
parseBatchBtn.addEventListener('click', parseBatchInput);

// 支持按Enter键快速解析（按住Shift+Enter可以换行）
batchInput.addEventListener('keydown', (e) => {
	if (e.key === 'Enter' && !e.shiftKey) {
		e.preventDefault();
		parseBatchInput();
	}
});

// 计算按钮事件
calculateBtn.addEventListener('click', () => {
	// 获取所有货物信息
	const cargoItems = document.querySelectorAll('.cargo-item');
	const cargos = [];

	// 显示加载状态
	resultDiv.classList.add('hidden');
	errorDiv.classList.add('hidden');
	loadingDiv.classList.remove('hidden');

	// 使用setTimeout让UI有机会更新
	setTimeout(() => {
		try {
			// 检查是否有货物
			if (cargoItems.length === 0) {
				throw new Error("请添加至少一种货物");
			}

			cargoItems.forEach((item, index) => {
				const length = parseFloat(item.querySelector('.cargo-length').value);
				const width = parseFloat(item.querySelector('.cargo-width').value);
				const height = parseFloat(item.querySelector('.cargo-height').value);
				const weight = parseFloat(item.querySelector('.cargo-weight').value);
				const quantity = parseInt(item.querySelector('.cargo-quantity').value);

				if (isNaN(length) || isNaN(width) || isNaN(height) || length <= 0 || width <=
					0 ||
					height <= 0) {
					throw new Error(`第${index + 1}个货物：尺寸必须为正数`);
				}

				if (isNaN(weight) || weight < 0) {
					throw new Error(`第${index + 1}个货物：重量不能为负数`);
				}

				if (isNaN(quantity) || quantity < 1) {
					throw new Error(`第${index + 1}个货物：数量必须至少为1`);
				}

				cargos.push({
					length,
					width,
					height,
					weight,
					quantity,
					id: index
				});
			});

			// 检查每种货车是否能装载所有货物
			const stackable = stackableCheckbox.checked;
			const suitableTrucks = [];

			// 按底面积从小到大排序，确保先检查底面积小的货车
			let sortedTrucks = [...trucks].sort((a, b) => {
				// 优先比较底面积
				const areaDiff = a.baseArea - b.baseArea;
				if (Math.abs(areaDiff) > 0.0001) {
					return areaDiff;
				}
				// 底面积相同则比较容积
				const volumeDiff = a.volume - b.volume;
				if (Math.abs(volumeDiff) > 0.0001) {
					return volumeDiff;
				}
				// 最后比较长度
				return a.effectiveDimension.length - b.effectiveDimension.length;
			});

			// 对每个货车进行检查
			sortedTrucks.forEach(truck => {
				const result = truck.canLoadCargos(cargos, stackable);

				if (result.canLoad) {
					suitableTrucks.push({
						truck: truck,
						reason: result.reason,
						efficiency: result.efficiency
					});
				}
			});

			// 排序：优先选择底面积小的货车
			suitableTrucks.sort((a, b) => {
				// 优先比较底面积
				const areaDiff = a.truck.baseArea - b.truck.baseArea;
				if (Math.abs(areaDiff) > 0.0001) {
					return areaDiff;
				}
				// 底面积相同则比较容积
				const volumeDiff = a.truck.volume - b.truck.volume;
				if (Math.abs(volumeDiff) > 0.0001) {
					return volumeDiff;
				}
				// 最后比较效率
				return b.efficiency - a.efficiency;
			});

			// 隐藏加载状态，显示结果
			loadingDiv.classList.add('hidden');
			errorDiv.classList.add('hidden');
			resultDiv.classList.remove('hidden');

			if (suitableTrucks.length === 0) {
				bestTruckDiv.innerHTML = `
                <p class="text-red-600 font-medium">没有找到合适的货车</p>
                <p class="text-sm mt-2 text-gray-600">尝试调整货物尺寸或选择可堆叠选项</p>
            `;
				otherTrucksContainer.innerHTML = '';
				return;
			}

			// 显示最佳匹配（底面积最小的能装下的货车）
			const bestTruck = suitableTrucks[0];
			bestTruckDiv.innerHTML = `
            <p class="font-bold text-green-700 flex items-center">
                <i class="fa fa-check-circle mr-2"></i> 最佳匹配: ${bestTruck.truck.type}
            </p>
            <div class="grid grid-cols-2 gap-2 mt-3 text-sm">
                <div class="text-gray-600">有效尺寸:</div>
                <div class="font-medium">${bestTruck.truck.effectiveDimension.length}×${bestTruck.truck.effectiveDimension.width}×${bestTruck.truck.effectiveDimension.height}cm</div>
                
                <div class="text-gray-600">最大载重:</div>
                <div class="font-medium">${bestTruck.truck.maxWeight.display}</div>
                
                <div class="text-gray-600">货车容积:</div>
                <div class="font-medium">${bestTruck.truck.volume.toFixed(2)}m³</div>
                
                <div class="text-gray-600">底面积:</div>
                <div class="font-medium">${bestTruck.truck.baseArea.toFixed(2)}m²</div>
                
                <div class="text-gray-600">装箱效率:</div>
                <div class="font-medium">${(bestTruck.efficiency*100).toFixed(1)}%</div>

            </div>
            <p class="text-sm mt-3 text-gray-700 bg-white p-2 rounded border">${bestTruck.reason}</p>
        `;

			// 显示其他合适车型
			otherTrucksContainer.innerHTML = '';
			if (suitableTrucks.length > 1) {
				suitableTrucks.slice(1).forEach(item => {
					const truckCard = document.createElement('div');
					truckCard.className = 'truck-card bg-white p-3 rounded-lg border';
					truckCard.innerHTML = `
                    <p class="font-medium text-blue-700">${item.truck.type}</p>
                    <div class="grid grid-cols-2 gap-1 mt-2 text-xs">
                        <div class="text-gray-600">尺寸:</div>
                        <div>${item.truck.effectiveDimension.length}×${item.truck.effectiveDimension.width}×${item.truck.effectiveDimension.height}cm</div>
                        
                        <div class="text-gray-600">容积:</div>
                        <div>${item.truck.volume.toFixed(2)}m³</div>
                        
                        <div class="text-gray-600">底面积:</div>
                        <div>${item.truck.baseArea.toFixed(2)}m²</div>
                        
                        <div class="text-gray-600">载重:</div>
                        <div>${item.truck.maxWeight.display}</div>
                        
                        <div class="text-gray-600">效率:</div>
                        <div>${(item.efficiency*100).toFixed(1)}%</div>
                    </div>
                `;
					otherTrucksContainer.appendChild(truckCard);
				});
			} else {
				otherTrucksContainer.innerHTML = '<p class="text-gray-500 text-sm">没有其他可用车型</p>';
			}

		} catch (e) {
			loadingDiv.classList.add('hidden');
			resultDiv.classList.add('hidden');
			errorDiv.textContent = e.message;
			errorDiv.classList.remove('hidden');
		}
	}, 100);
});

// 页面加载时初始化
window.addEventListener('load', () => {
	initTrucksTable();


});