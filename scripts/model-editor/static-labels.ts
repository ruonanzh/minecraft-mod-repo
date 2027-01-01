const modifier = navigator.platform.includes("Mac") ? "⌘" : "Ctrl";
const undo = " " + modifier + " + Z";
const redo = " " + modifier + " + Shift + Z";
const labels: Record<string, [simplified: string, traditional: string, english: string]> = {
  brand: ["像素模型工坊", "像素模型工坊", "Model Studio"],
  file: ["模型 JSON", "模型 JSON", "Model JSON"],
  loading: ["读取中", "讀取中", "Loading"],
  undo: ["撤销" + undo, "復原" + undo, "Undo" + undo],
  redo: ["重做" + redo, "重做" + redo, "Redo" + redo],
  copyJson: ["复制当前 JSON", "複製目前的 JSON", "Copy the current JSON"],
  copy: ["复制 JSON", "複製 JSON", "Copy JSON"],
  showViews: ["查看四视图", "查看四個視角", "Show all four views"],
  views: ["四视图", "四個視角", "Four views"],
  save: ["保存", "儲存", "Save"],
  parts: ["模型部件", "模型部件", "Parts"],
  addCube: ["添加方块", "新增方塊", "Add cube"],
  add: ["添加", "新增", "Add"],
  search: ["搜索部件", "搜尋部件", "Search parts"],
  show: ["显示全部", "顯示全部", "Show all"],
  reset: ["恢复原稿", "還原原稿", "Restore original"],
  viewport: ["模型 3D 视窗", "模型 3D 視窗", "3D model view"],
  home: ["重置视角", "重設視角", "Reset view"],
  perspective: ["立体", "立體", "3D"],
  front: ["正面", "正面", "Front"],
  side: ["侧面", "側面", "Side"],
  back: ["背面", "背面", "Back"],
  top: ["顶部", "頂部", "Top"],
  grid: ["显示或隐藏网格", "顯示或隱藏格線", "Show or hide the grid"],
  compareHint: ["切换原稿和当前效果", "切換原稿和目前的效果", "Switch between the original and your edits"],
  compare: ["对比原稿", "比較原稿", "Compare"],
  less: ["缩小", "縮小", "Zoom out"],
  scale: ["重置缩放", "重設縮放", "Reset zoom"],
  more: ["放大", "放大", "Zoom in"],
  properties: ["部件属性", "部件屬性", "Part properties"],
  duplicate: ["复制部件", "複製部件", "Duplicate part"],
  showNotes: ["查看批注和整体建议", "查看註解和整體建議", "Show notes and general feedback"],
  notes: ["批注", "註解", "Notes"],
  help: ["使用说明", "使用說明", "Help"],
  partActions: ["部件操作", "部件操作", "Part actions"],
  texture: ["更换贴图", "更換貼圖", "Change texture"],
  remove: ["删除方块", "刪除方塊", "Delete cube"],
  none: ["未选中", "未選取", "No selection"],
  pick: ["点击模型或左侧的部件", "點選模型或左側的部件", "Click the model or a part in the list."],
  controls: ["操作指南", "操作指南", "Controls"],
  face: ["选择一个面", "選取一個面", "Select a face"],
  click: ["单击", "點一下", "Click"],
  part: ["选整个部件", "選取整個部件", "Select a part"],
  alt: ["Alt + 单击", "Alt + 點一下", "Alt + click"],
  resize: ["拉伸所选面", "拉伸選取的面", "Resize from face"],
  scroll: ["滚轮", "滾輪", "Scroll"],
  move: ["移动部件", "移動部件", "Move part"],
  shiftDrag: ["Shift + 左拖", "Shift + 左鍵拖曳", "Shift + drag"],
  rotate: ["旋转视角", "旋轉視角", "Rotate view"],
  drag: ["左拖", "左鍵拖曳", "Drag"],
  zoom: ["缩放视图", "縮放視圖", "Zoom"],
  shiftScroll: ["Shift + 滚轮", "Shift + 滾輪", "Shift + scroll"],
  menu: ["操作菜单", "操作選單", "Open menu"],
  rightClick: ["右键", "按右鍵", "Right-click"],
  deselect: ["取消选择", "取消選取", "Deselect"],
  step: ["吸附步长", "吸附間距", "Snap step"],
  snap: ["移动和拉伸吸附步长", "移動和拉伸的吸附間距", "Snap step for moving and resizing"],
  helpTitle: ["如何编辑模型", "如何編輯模型", "How to edit your model"],
  selectHelp: [
    "点击模型上的一个面来选中它。按住 Alt 再点击可选中整个部件。按 Esc 或点击空白处可取消选择。",
    "點選模型上的一個面。按住 Alt 再點選可選取整個部件。按 Esc 或點選空白處可取消選取。",
    "Click a face to select it. Hold Alt and click to select the whole part. Press Esc or click empty space to clear the selection.",
  ],
  resizeHelp: [
    "选中顶面后，向上滚动可增高部件，向下滚动可降低部件。底面保持原位。部件的尺寸必须大于零。吸附步长决定每次移动或拉伸的距离。16 个单位等于一个方块。",
    "選取頂面後，向上滾動可增高部件，向下滾動可降低部件。底面保持原位。部件的尺寸必須大於零。吸附間距決定每次移動或拉伸的距離。16 個單位等於一個方塊。",
    "Select the top face. Scroll up to make the part taller or down to make it shorter. The bottom stays in place. The size must stay above zero. The snap step sets how far you move or resize a part. One block equals 16 units.",
  ],
  moveHelp: [
    "选中部件后，按住 Shift 用鼠标左键拖动它。转动视角可改变移动平面。按 Esc 可取消拖动。输入尺寸时，坐标值最小的角保持原位。新设的旋转以部件中心为轴心，已有的旋转保留原轴心。",
    "選取部件後，按住 Shift 用滑鼠左鍵拖曳。轉動視角可改變移動平面。按 Esc 可取消拖曳。輸入尺寸時，座標值最小的角保持原位。新設的旋轉以部件中心為軸心，已有的旋轉保留原軸心。",
    "Select a part, then hold Shift and drag it with the left mouse button. Rotate the view to change the plane of movement. Press Esc to cancel the drag. When you enter a size, the corner with the lowest coordinates stays in place. New rotations use the center of the part. Existing rotations keep their pivot.",
  ],
  viewHelp: [
    "按住左键或中键拖动，每次旋转 5°。按住右键拖动可平移，双击空白处可重置视角。按住 Shift 滚动可缩放视图，每次 10%。没有选中面时，直接滚动也能缩放。箭头表示选中面的朝向。圆点表示朝向你，叉号表示背向你。",
    "按住左鍵或中鍵拖曳，每次旋轉 5°。按住右鍵拖曳可平移，按兩下空白處可重設視角。按住 Shift 滾動可縮放視圖，每次 10%。未選取面時，直接滾動也能縮放。箭頭表示選取面的朝向。圓點表示朝向你，叉號表示背向你。",
    "Drag with the left or middle button to rotate in steps of 5°. Drag with the right button to pan. Double-click empty space to reset the view. Hold Shift and scroll to zoom in steps of 10%. If no face is selected, you can also scroll without Shift. The arrow shows which way the selected face points. A dot points toward you and a cross points away.",
  ],
  menuHelp: [
    "右键点击空白处可添加方块。右键点击部件或选中的面可更换贴图或添加批注。复制和删除会影响整个部件。眼睛图标只控制预览中的显示。你可以撤销最近 50 步操作。",
    "在空白處按右鍵可新增方塊。在部件或選取的面上按右鍵可更換貼圖或新增註解。複製和刪除會影響整個部件。眼睛圖示只控制預覽中的顯示。你可以復原最近 50 步操作。",
    "Right-click empty space to add a cube. Right-click a part or a selected face to change its texture or add a note. Duplicate and delete affect the whole part. The eye icon only changes visibility in the preview. You can undo up to 50 edits.",
  ],
  noteHelp: [
    "选中面或部件后，点击“当前批注”旁的加号，写下你希望怎么改。点击已保存的批注即可回到对应位置。对整个模型的意见请写在“整体建议”里。重新打开文件前，请先把批注发送到会话。模型文件不会保存批注。",
    "選取面或部件後，點選「目前註解」旁的加號，寫下你希望怎麼改。點選已儲存的註解即可回到對應位置。對整個模型的意見請寫在「整體建議」裡。重新開啟檔案前，請先把註解傳送至對話。模型檔案不會儲存註解。",
    "Select a face or part, then click the plus sign next to its name to add a note. Click a saved note to return to that spot. Use General feedback for the whole model. Send your notes to chat before reopening the file. The model file does not store notes.",
  ],
  saveHelp: [
    "保存只会更新当前模型的 JSON 文件。如果其他应用修改了这个文件，编辑器会停止写入。首次编辑从父模型继承的部件时，编辑器会把部件写入当前模型。",
    "儲存只會更新目前模型的 JSON 檔案。如果其他應用程式修改了這個檔案，編輯器會停止寫入。首次編輯從父模型繼承的部件時，編輯器會把部件寫入目前的模型。",
    "Save updates only the current model JSON file. If another app changes that file, the editor stops saving. When you first edit a part from a parent model, the editor copies the parts into this model.",
  ],
  textureHelp: [
    "编辑器从当前模组读取父模型和贴图。粉黑格表示找不到贴图。调整尺寸时，编辑器会调整侧面使用的贴图区域，保持像素大小。到达贴图边缘时，取图区域会平移。如果整张贴图都不够大，请再加一个方块。",
    "編輯器從目前的模組讀取父模型和貼圖。粉黑格表示找不到貼圖。調整尺寸時，編輯器會調整側面使用的貼圖區域，維持像素大小。到達貼圖邊緣時，取圖區域會平移。如果整張貼圖都不夠大，請再新增一個方塊。",
    "The editor reads parent models and textures from this mod. Pink and black squares indicate a missing texture. When you resize a part, the editor adjusts the texture area on its sides to keep the pixel size. At the edge, it shifts the area. If the texture is too small, add another cube.",
  ],
  viewsHelp: [
    "四视图上排是立体和正面，下排是侧面和背面斜视。光照仅供预览。发送批注时会附上部件和坐标。对某个面的批注还会附上朝向。",
    "四個視角的上排是立體和正面，下排是側面和背面斜視。光照僅供預覽。傳送註解時會附上部件和座標。針對某個面的註解還會附上朝向。",
    "The top row shows the 3D and front views. The bottom row shows the side and rear angle. Lighting is for preview only. Each note includes the part and its coordinates. Notes on faces also include the direction.",
  ],
  close: ["知道了", "知道了", "Got it"],
};

export function translateStatic(language: string) {
  const index = language === "en-US" ? 2 : language === "zh-TW" ? 1 : 0;
  const template = document.querySelector<HTMLTemplateElement>("#emptyPanel")!;
  for (const root of [document, template.content]) {
    for (const el of root.querySelectorAll<HTMLElement>(
      "[data-label],[data-title],[data-aria],[data-placeholder]",
    )) {
      const { label, title, aria, placeholder } = el.dataset;
      if (title) el.title = labels[title][index];
      if (aria) el.setAttribute("aria-label", labels[aria][index]);
      if (placeholder) el.setAttribute("placeholder", labels[placeholder][index]);
      if (!label) continue;
      // Keep SVG icons, nested controls and live values such as the file name.
      const text = [...el.childNodes].find(
        (node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim(),
      );
      const choices = labels[label];
      if (!text) el.append(choices[index]);
      else if (choices.includes(text.textContent!.trim())) {
        text.textContent = text.textContent!.replace(text.textContent!.trim(), choices[index]);
      }
    }
  }
}
