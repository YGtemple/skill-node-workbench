# 技能节点工作台

我把短视频制作的九个节点开放成技能槽位：上传自己的 Markdown 技能，绑定到节点，查看装配后的提示词，再按创作需要替换和调整。

**[打开工作台](https://ygtemple.github.io/skill-node-workbench/)**

## 从这里开始

| 文件或目录 | 内容 |
| --- | --- |
| [index.html](index.html) | 工作台入口 |
| [skills/格式示例-剧本四拍.md](skills/%E6%A0%BC%E5%BC%8F%E7%A4%BA%E4%BE%8B-%E5%89%A7%E6%9C%AC%E5%9B%9B%E6%8B%8D.md) | 可直接修改的技能示例 |
| [lib/skill-format.js](lib/skill-format.js) | 技能解析与提示词装配 |
| [tests/test-skill-format.js](tests/test-skill-format.js) | 格式检查 |
| [打开工作台.bat](%E6%89%93%E5%BC%80%E5%B7%A5%E4%BD%9C%E5%8F%B0.bat) | Windows 打开入口 |
| [GUIDE.md](GUIDE.md) | 详细使用指南与资源清单 |

## 使用方法

双击 index.html 或打开工作台.bat。先上传技能，再选择节点并绑定；字段格式与导入方式见 [GUIDE.md](GUIDE.md)。格式检查可运行 node tests/test-skill-format.js。

## 当前状态

技能、参数和绑定关系保存在当前浏览器中，可用 JSON 导出迁移。该工作台主要完成技能编排和提示词装配；调用外部模型与生成媒体需要相应配置或配套程序。
